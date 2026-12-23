import {
  chunkMarkdownDocument,
  computeLexicalOverlap,
  cosineSimilarity,
  hashActorId,
  tokenizeSearchTerms,
  type AiEmbeddingProvider,
  type KnowledgeChunkContextCandidate,
} from "@lifeos/ai";
import type { Logger } from "pino";
import type {
  KnowledgeVectorStorePort,
  NoteChunkUpsertInput,
  NoteSourceForIndexing,
} from "./vector-store.port.js";

export interface RetrieveNotesOptions {
  topK?: number;
  minScore?: number;
  folder?: string;
  tagSlugs?: string[];
  includeArchived?: boolean;
  maxChunksPerNote?: number;
}

export class NoteRagService {
  constructor(
    private readonly vectorStore: KnowledgeVectorStorePort,
    private readonly embeddingProvider: AiEmbeddingProvider,
    private readonly logger: Logger,
  ) {}

  async indexNote(note: NoteSourceForIndexing): Promise<number> {
    const chunks = chunkMarkdownDocument({
      noteId: note.id,
      title: note.title,
      contentMarkdown: note.contentMarkdown,
      folder: note.folder,
      tagSlugs: note.tagSlugs,
      isArchived: note.isArchived,
    });

    if (chunks.length === 0) {
      await this.vectorStore.deleteNoteChunks(note.userId, note.id);
      return 0;
    }

    const existing = await this.vectorStore.findNoteChunkHashes(note.userId, note.id);
    const existingByHash = new Map(existing.map((e) => [e.contentHash, e]));
    const targetModel = this.embeddingProvider.isConfigured()
      ? this.embeddingProvider.embeddingModel
      : "lexical-only";

    const toEmbedIndexes: number[] = [];
    const embeddingsByIdx = new Map<number, number[]>();

    chunks.forEach((chunk, idx) => {
      const cached = existingByHash.get(chunk.contentHash);
      if (
        cached &&
        cached.embeddingModel === targetModel &&
        (targetModel === "lexical-only" || cached.embedding.length > 0)
      ) {
        embeddingsByIdx.set(idx, cached.embedding);
      } else {
        toEmbedIndexes.push(idx);
      }
    });

    if (toEmbedIndexes.length > 0 && this.embeddingProvider.isConfigured()) {
      try {
        const texts = toEmbedIndexes.map((idx) => chunks[idx]!.content);
        const vectors = await this.embeddingProvider.embedTexts(texts);
        toEmbedIndexes.forEach((chunkIdx, pos) => {
          embeddingsByIdx.set(chunkIdx, vectors[pos] ?? []);
        });
      } catch (error) {
        this.logger.warn(
          {
            event: "rag.embedding.fallback_lexical",
            actorHash: hashActorId(note.userId),
            noteId: note.id,
            errorName: error instanceof Error ? error.name : "Unknown",
          },
          "Embedding generation failed; storing chunks with lexical-only vectors",
        );
      }
    }

    const upsertRecords: NoteChunkUpsertInput[] = chunks.map((chunk, idx) => {
      const vec = embeddingsByIdx.get(idx) ?? [];
      return {
        chunkIndex: chunk.chunkIndex,
        headingPath: chunk.headingPath,
        content: chunk.content,
        tokenCount: chunk.tokenCount,
        contentHash: chunk.contentHash,
        folder: chunk.folder,
        tagSlugs: chunk.tagSlugs,
        isArchived: chunk.isArchived,
        embeddingModel: vec.length > 0 ? targetModel : "lexical-only",
        embeddingDim: vec.length,
        embedding: vec,
      };
    });

    await this.vectorStore.replaceNoteChunks(note.userId, note.id, upsertRecords);
    return upsertRecords.length;
  }

  async reindexUserNotes(
    userId: string,
    noteIds?: string[],
  ): Promise<{ indexedNotes: number; totalChunks: number }> {
    const notes = await this.vectorStore.fetchUserNotesForIndexing(userId, noteIds);
    let totalChunks = 0;
    for (const note of notes) {
      totalChunks += await this.indexNote(note);
    }
    return { indexedNotes: notes.length, totalChunks };
  }

  async removeNoteIndex(userId: string, noteId: string): Promise<void> {
    await this.vectorStore.deleteNoteChunks(userId, noteId);
  }

  async retrieveRelevantChunks(
    userId: string,
    query: string,
    options: RetrieveNotesOptions = {},
  ): Promise<KnowledgeChunkContextCandidate[]> {
    const topK = options.topK ?? 5;
    const minScore = options.minScore ?? 0.12;
    const maxChunksPerNote = options.maxChunksPerNote ?? 2;

    const normalizedTags = (options.tagSlugs ?? [])
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const candidates = await this.vectorStore.findCandidateChunks(userId, {
      folder: options.folder,
      tagSlugs: normalizedTags.length > 0 ? normalizedTags : undefined,
      includeArchived: options.includeArchived,
      limit: 250,
    });

    if (candidates.length === 0) return [];

    const queryTerms = tokenizeSearchTerms(query);
    let queryVector: number[] = [];
    const hasEmbeddedCandidates = candidates.some((c) => c.embedding.length > 0);

    if (hasEmbeddedCandidates && this.embeddingProvider.isConfigured()) {
      try {
        queryVector = await this.embeddingProvider.embedQuery(query);
      } catch {
        queryVector = [];
      }
    }

    const scored = candidates
      .map((chunk) => {
        const lexical = computeLexicalOverlap(queryTerms, chunk.content);
        const canCompareVectors =
          queryVector.length > 0 &&
          chunk.embedding.length > 0 &&
          chunk.embedding.length === queryVector.length;
        const cosine = canCompareVectors
          ? Math.max(0, cosineSimilarity(queryVector, chunk.embedding))
          : 0;
        const score = canCompareVectors ? 0.72 * cosine + 0.28 * lexical : lexical;
        return {
          chunk,
          score,
        };
      })
      .filter((entry) => entry.score >= minScore)
      .sort((a, b) => b.score - a.score);

    const perNoteCount = new Map<string, number>();
    const results: KnowledgeChunkContextCandidate[] = [];

    for (const entry of scored) {
      const seen = perNoteCount.get(entry.chunk.noteId) ?? 0;
      if (seen >= maxChunksPerNote) continue;
      perNoteCount.set(entry.chunk.noteId, seen + 1);

      results.push({
        noteId: entry.chunk.noteId,
        title: entry.chunk.noteTitle,
        chunkIndex: entry.chunk.chunkIndex,
        headingPath: entry.chunk.headingPath,
        folder: entry.chunk.folder,
        tagSlugs: entry.chunk.tagSlugs,
        content: entry.chunk.content,
        score: entry.score,
      });

      if (results.length >= topK) break;
    }

    return results;
  }
}
