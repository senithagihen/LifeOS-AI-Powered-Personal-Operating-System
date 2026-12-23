# LifeOS — Context Management & Personal Knowledge RAG Architecture

**Document Version:** 1.0.0  
**Related Documents:** [AI_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/AI_ARCHITECTURE.md) | [SECURITY_ARCHITECTURE.md](file:///c:/Users/senit/Desktop/WEB-DEV/Projects/LifeOS-AI-Powered-Personal-Operating-System/docs/architecture/SECURITY_ARCHITECTURE.md)

---

## 1. Overview & Design Goals

LifeOS avoids dumping a user's entire database into Gemini prompts. Instead, every request passes through a **tenant-isolated, token-budgeted Context Management & RAG Pipeline** spanning `packages/ai` (pure chunking, embeddings, ranking, compression, summarization) and `apps/api/src/modules/ai` (database-backed retrieval & orchestration):

1. **Strict Tenant Isolation:** Every SQL query and vector search filters unconditionally by `userId = actor.userId`.
2. **Intent-Aware Selective Retrieval:** Only tasks, upcoming calendar blocks, active goals/habits, and top-K relevant note chunks matching the user's current request are loaded.
3. **Token Budgeting & Compression:** Domain records are compressed into dense single-line summaries and allocated dynamic token budgets bounded by `maxContextTokens` (default `3,200` tokens).
4. **Prompt Injection Defense:** Retrieved personal records are stripped of closing fence tags and wrapped inside readonly `<user_data>` XML delimiters.
5. **Durable Conversation Summarization:** Older turns beyond the recent sliding window (`8` turns verbatim) are compressed into `Conversation.summary` so long-running threads retain memory without unbounded prompt growth.

---

## 2. End-to-End Pipeline Architecture

```mermaid
flowchart LR
    Query["User Query + Filters"] --> ConvMgr["Conversation Windowing & Summary"]
    Query --> DomainRetriever["Parallel Domain Retriever (userId scoped)"]
    Query --> RagRetriever["Hybrid Note RAG Retriever (userId scoped)"]

    DomainRetriever -->|"Tasks, Calendar, Goals, Habits"| Prioritizer["Intent-Weighted Filter, Rank & Compress"]
    RagRetriever -->|"Top-K NoteChunks (Vector + Lexical)"| Prioritizer

    Prioritizer --> TokenCap["Token-Aware Assembler (<user_data> Fences)"]
    ConvMgr -->|"Running Summary + Last 8 Turns"| PromptBuilder["System Instruction + History"]
    TokenCap --> PromptBuilder
    PromptBuilder --> Gemini["Google Gemini SDK (@google/genai)"]
```

---

## 3. PostgreSQL Vector Storage Evaluation & Choice

### Evaluated Options

| Approach                                          | Pros                                                                                    | Cons / Operational Impact                                                                                 | Fit for Current LifeOS Stack                           |
| :------------------------------------------------ | :-------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- | :----------------------------------------------------- |
| **PostgreSQL `DOUBLE PRECISION[]` (`Float[]`)**   | Works on vanilla `postgres:16-alpine` & all hosted Postgres plans; native Prisma schema | Exact scan per user (`O(N_user_chunks)`); lacks approximate HNSW index in SQL                             | **Selected Now** — zero infra friction & fast per-user |
| **`pgvector` (`vector(768)` + HNSW index)**       | Sub-millisecond ANN vector similarity inside Postgres at >100k chunks                   | Requires `pgvector/pgvector:pg16` Docker image, `CREATE EXTENSION vector`, and Prisma `Unsupported()` SQL | **Recommended Production Upgrade Path**                |
| **External Vector DB (Pinecone/Qdrant/Weaviate)** | Managed ANN indexing & horizontal scale                                                 | Adds second datastore, split-brain consistency on note deletes, and extra cross-tenant ACL risk           | Unnecessary complexity at personal productivity scale  |

### Chosen Design (`KnowledgeVectorStorePort` + `NoteChunk`)

We store chunks in PostgreSQL table `note_chunks` (`NoteChunk` model in `apps/api/prisma/schema.prisma`) behind `KnowledgeVectorStorePort`:

- **Metadata columns:** `user_id`, `note_id`, `chunk_index`, `heading_path`, `folder`, `tag_slugs` (`TEXT[]`), `is_archived`, `content_hash` (SHA-256), `embedding_model`, `embedding_dim`, `embedding` (`DOUBLE PRECISION[]`).
- **Why this works cleanly:** A personal knowledge base typically contains hundreds to a few thousand notes per user (`user_id` indexed). Pre-filtering by `user_id`, `is_archived`, `folder`, and `tag_slugs` keeps candidate sets small (`take: 250`), enabling exact hybrid cosine + lexical ranking in milliseconds while preserving transactional consistency on note updates/deletes.
- **Zero-rewrite `pgvector` upgrade path:** Replace `findCandidateChunks` inside `NoteRagRepository` with `ORDER BY embedding_vec <=> $queryVec::vector` once `pgvector` extension is enabled on PostgreSQL:
  ```sql
  CREATE EXTENSION IF NOT EXISTS vector;
  ALTER TABLE note_chunks ADD COLUMN embedding_vec vector(768);
  CREATE INDEX note_chunks_hnsw_idx ON note_chunks USING hnsw (embedding_vec vector_cosine_ops);
  ```

---

## 4. RAG Pipeline for Personal Notes

1. **Ingestion (`NotesService` -> `NoteRagService`):**
   - Triggered automatically when notes are created, updated, restored, soft-deleted, or purged via `/api/v1/notes`, or manually via `POST /api/v1/ai/notes/reindex`.
   - **Text Extraction:** `extractPlainTextFromMarkdown` strips YAML frontmatter and HTML tags while retaining Markdown headings and lists.
   - **Heading-Aware Chunking:** `chunkMarkdownDocument` splits notes along `H1–H3` headings into `~260`-token windows with `45`-token paragraph/word overlap and records `headingPath`.
   - **Hash Caching:** Computes SHA-256 `contentHash` per chunk and skips Gemini embedding calls (`text-embedding-004`, 768 dims via `@google/genai`) when chunk hashes & model already match.
2. **Hybrid Similarity Retrieval & Metadata Filtering:**
   - Filters candidates in SQL by `userId`, `deletedAt IS NULL`, optional `folder`, `tagSlugs`, and `includeArchived`.
   - Computes `score = 0.72 * max(0, cosineSimilarity) + 0.28 * lexicalOverlap` (or `1.0 * lexicalOverlap` if `GEMINI_API_KEY` is unconfigured), drops chunks below `minScore`, and caps results at `2` chunks per note for source diversity.

---

## 5. Known Limitations

1. **Linear Per-User Vector Scan Without `pgvector`:** Until migrated to `pgvector` HNSW indexes, candidate scoring runs in application memory bounded at `250` most-recently-updated chunks per user (matching metadata filters). Users with >10,000 notes should enable the `pgvector` upgrade SQL above.
2. **Approximate Token Estimation:** `estimateTokens` uses a deterministic character/word heuristic (`ceil(chars / 3.8)` / `words * 1.25`) rather than invoking Gemini's remote `countTokens` RPC on every turn to avoid adding latency.
3. **Markdown/Text Extraction Scope:** Current document ingestion targets Markdown text (`Note.contentMarkdown`); binary attachments (PDF/DOCX OCR) are not ingested in MVP.
4. **Best-Effort Indexing Under Key Absence:** If `GEMINI_API_KEY` is missing or the embedding API fails during a Note save, CRUD succeeds without blocking and chunks are indexed in lexical-only mode until `POST /api/v1/ai/notes/reindex` runs with a valid key.
