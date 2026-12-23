import { randomUUID } from "node:crypto";
import type { AiEmbeddingProvider, AiTextProvider } from "@lifeos/ai";
import pino from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type { ContextRetrieverRepositoryPort } from "../context/context-retriever.repository.js";
import { ContextRetrieverService } from "../context/context-retriever.service.js";
import { NoteRagService } from "../rag/note-rag.service.js";
import type {
  KnowledgeVectorStorePort,
  NoteSourceForIndexing,
  StoredNoteChunk,
} from "../rag/vector-store.port.js";

const USER_A_ID = "11111111-1111-4111-8111-111111111111";
const USER_B_ID = "22222222-2222-4222-8222-222222222222";

const USER_A: AuthenticatedUserContext = {
  userId: USER_A_ID,
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "Alex",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

const USER_B: AuthenticatedUserContext = {
  userId: USER_B_ID,
  clerkUserId: "clerk_user_b",
  email: "b@lifeos.dev",
  displayName: "Taylor",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

function createInMemoryVectorStore(seedNotes: NoteSourceForIndexing[]): KnowledgeVectorStorePort {
  const chunks: StoredNoteChunk[] = [];
  const noteTitles = new Map(seedNotes.map((n) => [n.id, n.title]));

  return {
    async replaceNoteChunks(userId, noteId, incoming) {
      for (let i = chunks.length - 1; i >= 0; i--) {
        if (chunks[i]?.userId === userId && chunks[i]?.noteId === noteId) {
          chunks.splice(i, 1);
        }
      }
      for (const item of incoming) {
        chunks.push({
          id: randomUUID(),
          userId,
          noteId,
          noteTitle: noteTitles.get(noteId) ?? "Note",
          ...item,
        });
      }
    },
    async deleteNoteChunks(userId, noteId) {
      for (let i = chunks.length - 1; i >= 0; i--) {
        if (chunks[i]?.userId === userId && chunks[i]?.noteId === noteId) {
          chunks.splice(i, 1);
        }
      }
    },
    async findNoteChunkHashes(userId, noteId) {
      return chunks
        .filter((c) => c.userId === userId && c.noteId === noteId)
        .map((c) => ({
          chunkIndex: c.chunkIndex,
          contentHash: c.contentHash,
          embeddingModel: c.embeddingModel,
          embedding: c.embedding,
        }));
    },
    async findCandidateChunks(userId, filter) {
      return chunks.filter((c) => {
        if (c.userId !== userId) return false;
        if (!filter.includeArchived && c.isArchived) return false;
        if (filter.folder && c.folder !== filter.folder) return false;
        if (
          filter.tagSlugs &&
          filter.tagSlugs.length > 0 &&
          !filter.tagSlugs.some((tag) => c.tagSlugs.includes(tag))
        ) {
          return false;
        }
        return true;
      });
    },
    async fetchUserNotesForIndexing(userId, noteIds) {
      return seedNotes.filter((n) => n.userId === userId && (!noteIds || noteIds.includes(n.id)));
    },
  };
}

describe("RAG Pipeline Permissions, Metadata Filtering & Context Preview", () => {
  it("enforces strict user isolation, metadata filtering, and content-hash dedupe in NoteRagService", async () => {
    const noteA1: NoteSourceForIndexing = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      userId: USER_A_ID,
      title: "Project Phoenix Architecture",
      contentMarkdown: "# Storage\nUse PostgreSQL with strict tenant scoping for Phoenix.",
      folder: "Engineering",
      tagSlugs: ["architecture", "postgres"],
      isArchived: false,
    };
    const noteA2Archived: NoteSourceForIndexing = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      userId: USER_A_ID,
      title: "Old Phoenix Notes",
      contentMarkdown: "Deprecated Phoenix notes from last year.",
      folder: "Archive",
      tagSlugs: ["legacy"],
      isArchived: true,
    };
    const noteBSecret: NoteSourceForIndexing = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      userId: USER_B_ID,
      title: "Secret Phoenix Acquisition",
      contentMarkdown: "User B confidential Phoenix acquisition strategy.",
      folder: "Engineering",
      tagSlugs: ["architecture"],
      isArchived: false,
    };

    const store = createInMemoryVectorStore([noteA1, noteA2Archived, noteBSecret]);

    const embedTextsMock = vi.fn(async (texts: string[]) =>
      texts.map((text) => (text.toLowerCase().includes("phoenix") ? [0.95, 0.05] : [0.1, 0.9])),
    );
    const embedQueryMock = vi.fn(async () => [0.95, 0.05]);

    const embeddingProvider: AiEmbeddingProvider = {
      providerName: "mock-embeddings",
      embeddingModel: "text-embedding-004",
      dimensions: 2,
      isConfigured: () => true,
      embedTexts: embedTextsMock,
      embedQuery: embedQueryMock,
    };

    const ragService = new NoteRagService(store, embeddingProvider, pino({ level: "silent" }));

    await ragService.reindexUserNotes(USER_A_ID);
    await ragService.reindexUserNotes(USER_B_ID);

    // Reindexing unchanged noteA1 must reuse cached contentHash embeddings (zero extra embedTexts calls)
    const callsBefore = embedTextsMock.mock.calls.length;
    await ragService.indexNote(noteA1);
    expect(embedTextsMock.mock.calls.length).toBe(callsBefore);

    // Query as User A: only User A's non-archived matching notes returned; NEVER User B's confidential note
    const resultsUserA = await ragService.retrieveRelevantChunks(
      USER_A_ID,
      "Phoenix architecture",
      {
        folder: "Engineering",
        tagSlugs: ["architecture"],
      },
    );

    expect(resultsUserA).toHaveLength(1);
    expect(resultsUserA[0]?.noteId).toBe(noteA1.id);
    expect(resultsUserA.some((r) => r.noteId === noteBSecret.id)).toBe(false);
    expect(resultsUserA.some((r) => r.noteId === noteA2Archived.id)).toBe(false);

    // Deleting User A's note removes chunks from retrieval
    await ragService.removeNoteIndex(USER_A_ID, noteA1.id);
    const afterDelete = await ragService.retrieveRelevantChunks(USER_A_ID, "Phoenix");
    expect(afterDelete).toHaveLength(0);
  });

  it("exposes authenticated POST /api/v1/ai/context/preview and POST /api/v1/ai/notes/reindex", async () => {
    const noteA: NoteSourceForIndexing = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      userId: USER_A_ID,
      title: "Launch Checklist",
      contentMarkdown: "# Deployment\nVerify Clerk keys and Prisma migrations.",
      folder: "Ops",
      tagSlugs: ["launch"],
      isArchived: false,
    };

    const store = createInMemoryVectorStore([noteA]);
    const embeddingProvider: AiEmbeddingProvider = {
      providerName: "lexical",
      embeddingModel: "none",
      dimensions: 0,
      isConfigured: () => false,
      embedTexts: async () => [],
      embedQuery: async () => [],
    };

    const contextRepo: ContextRetrieverRepositoryPort = {
      async fetchDomainCandidates(userId) {
        return {
          profile: {
            userId,
            displayName: userId === USER_B_ID ? "Taylor" : "Alex",
            timezone: "UTC",
            workHoursStart: "09:00",
            workHoursEnd: "17:30",
            focusAreas: ["Ops"],
            localDate: "2026-12-23",
          },
          tasks: [
            {
              id: "t-1",
              title: "Verify Launch Checklist",
              status: "TODO",
              priority: "URGENT",
              dueAt: "2026-12-23T17:00:00.000Z",
              estimatedMinutes: 30,
              projectTitle: "Release",
              tags: ["launch"],
              isOverdue: false,
              isDueToday: true,
            },
          ],
          goals: [],
          habits: [],
          calendarEvents: [],
        };
      },
    };

    const authRepo: UserProfileRepositoryPort = {
      findByClerkUserId: async (clerkId) => (clerkId === USER_B.clerkUserId ? USER_B : USER_A),
      upsertFromClerkIdentity: async (identity) =>
        identity.clerkUserId === USER_B.clerkUserId ? USER_B : USER_A,
    };

    const mockAiProvider: AiTextProvider = {
      providerName: "mock",
      resolveModel: () => "gemini-2.5-flash",
      generateText: vi.fn(),
      async *streamText() {
        yield { type: "delta", text: "" };
      },
    };

    const app = createApp({
      env: parseEnv({ NODE_ENV: "test" }),
      logger: pino({ level: "silent" }),
      checkDatabase: async () => true,
      userProfileRepository: authRepo,
      aiProvider: mockAiProvider,
      aiEmbeddingProvider: embeddingProvider,
      knowledgeVectorStore: store,
      contextRetrieverRepository: contextRepo,
      resolveClerkAuth: (req) => {
        const header = req.header("x-test-clerk-user");
        return header ? { clerkUserId: header, sessionId: "sess_1" } : null;
      },
    });

    // Trigger reindex as User A
    const reindexRes = await request(app)
      .post("/api/v1/ai/notes/reindex")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({});

    expect(reindexRes.status).toBe(200);
    expect(reindexRes.body.data).toEqual({ indexedNotes: 1, totalChunks: 1 });

    // Preview context as User A sees Launch Checklist note
    const previewA = await request(app)
      .post("/api/v1/ai/context/preview")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ query: "Deployment launch checklist", filters: { noteFolder: "Ops" } });

    expect(previewA.status).toBe(200);
    expect(previewA.body.data.telemetry.includedTasks).toBe(1);
    expect(previewA.body.data.telemetry.includedNoteChunks).toBe(1);
    expect(previewA.body.data.retrievedNotes[0]?.noteId).toBe(noteA.id);

    // Preview context as User B must NOT retrieve User A's note
    const previewB = await request(app)
      .post("/api/v1/ai/context/preview")
      .set("x-test-clerk-user", USER_B.clerkUserId)
      .send({ query: "Deployment launch checklist" });

    expect(previewB.status).toBe(200);
    expect(previewB.body.data.retrievedNotes).toHaveLength(0);
  });

  it("also exercises ContextRetrieverService unit directly", async () => {
    const rag = new NoteRagService(
      createInMemoryVectorStore([]),
      {
        providerName: "lexical",
        embeddingModel: "none",
        dimensions: 0,
        isConfigured: () => false,
        embedTexts: async () => [],
        embedQuery: async () => [],
      },
      pino({ level: "silent" }),
    );
    const service = new ContextRetrieverService(
      {
        fetchDomainCandidates: async () => ({
          profile: {
            userId: USER_A_ID,
            displayName: "Alex",
            timezone: "UTC",
            workHoursStart: "09:00",
            workHoursEnd: "17:00",
            focusAreas: [],
            localDate: "2026-12-23",
          },
          tasks: [],
          goals: [],
          habits: [],
          calendarEvents: [],
        }),
      },
      rag,
    );

    const ctx = await service.buildContextForUser({
      actor: USER_A,
      query: "Summary",
    });
    expect(ctx.telemetry.estimatedContextTokens).toBeGreaterThan(0);
  });
});
