import { randomUUID } from "node:crypto";
import { PassThrough } from "node:stream";
import {
  AiProviderError,
  type AiGenerateRequest,
  type AiStreamChunk,
  type AiTextProvider,
} from "@lifeos/ai";
import type { AiConversationDto, AiMessageDto } from "@lifeos/shared";
import pino from "pino";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type { AiRepositoryPort } from "../ai.repository.js";
import type { ContextRetrieverRepositoryPort } from "../context/context-retriever.repository.js";
import type { KnowledgeVectorStorePort } from "../rag/vector-store.port.js";

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "Alex Rivera",
  role: "USER",
  timezone: "America/New_York",
  onboardingCompleted: true,
};

const USER_B: AuthenticatedUserContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  clerkUserId: "clerk_user_b",
  email: "b@lifeos.dev",
  displayName: "Taylor Morgan",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

interface StoredRun {
  id: string;
  userId: string;
  status: "RUNNING" | "COMPLETED" | "FAILED";
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  errorCode?: string;
}

function createInMemoryAiRepo(): AiRepositoryPort & { runs: StoredRun[] } {
  const conversations = new Map<string, AiConversationDto>();
  const messages: AiMessageDto[] = [];
  const runs: StoredRun[] = [];

  return {
    runs,
    async createConversation(userId, title) {
      const now = new Date().toISOString();
      const conv: AiConversationDto = {
        id: randomUUID(),
        userId,
        title,
        isArchived: false,
        lastMessageAt: null,
        createdAt: now,
        updatedAt: now,
      };
      conversations.set(conv.id, conv);
      return conv;
    },
    async findConversationById(userId, conversationId) {
      const found = conversations.get(conversationId);
      if (!found || found.userId !== userId) return null;
      return found;
    },
    async updateConversationSummary(userId, conversationId, summary) {
      const found = conversations.get(conversationId);
      if (found && found.userId === userId) {
        found.summary = summary;
      }
    },
    async listConversations(userId, page, limit) {
      const owned = [...conversations.values()].filter((c) => c.userId === userId);
      const start = (page - 1) * limit;
      return { items: owned.slice(start, start + limit), total: owned.length };
    },
    async listRecentMessages(_userId, conversationId, limit) {
      const matching = messages.filter((m) => m.conversationId === conversationId);
      return matching.slice(-limit);
    },
    async createMessage(params) {
      const now = new Date().toISOString();
      const msg: AiMessageDto = {
        id: randomUUID(),
        conversationId: params.conversationId,
        role: params.role,
        content: params.content,
        createdAt: now,
      };
      messages.push(msg);
      const conv = conversations.get(params.conversationId);
      if (conv) {
        conv.lastMessageAt = now;
        conv.updatedAt = now;
      }
      return msg;
    },
    async createAgentRun(input) {
      const id = randomUUID();
      runs.push({
        id,
        userId: input.userId,
        status: "RUNNING",
        modelName: input.modelName,
        promptTokens: 0,
        completionTokens: 0,
      });
      return id;
    },
    async completeAgentRun(input) {
      const run = runs.find((r) => r.id === input.runId);
      if (run) {
        run.status = "COMPLETED";
        run.modelName = input.modelName;
        run.promptTokens = input.promptTokens;
        run.completionTokens = input.completionTokens;
      }
    },
    async failAgentRun(input) {
      const run = runs.find((r) => r.id === input.runId);
      if (run) {
        run.status = "FAILED";
        run.errorCode = input.errorCode;
      }
    },
    async fetchUserContextSummary() {
      return {
        displayName: "Alex Rivera",
        timezone: "America/New_York",
        workHoursStart: "09:00",
        workHoursEnd: "17:30",
        focusAreas: ["Work", "Health"],
        localDate: "2026-12-23",
        openTaskCount: 2,
        topTodayTaskTitles: ["Prepare Q1 Architecture"],
        activeHabitCount: 3,
        activeGoalTitles: ["Ship LifeOS v1"],
      };
    },
  };
}

function setupTestApp(options?: {
  aiProvider?: AiTextProvider;
  aiRateLimitMaxRequests?: number;
  captureLogs?: string[];
}) {
  const aiRepo = createInMemoryAiRepo();
  const capturedRequests: AiGenerateRequest[] = [];

  const aiProvider: AiTextProvider = options?.aiProvider ?? {
    providerName: "mock-gemini",
    resolveModel: (tier) => (tier === "reasoning" ? "gemini-2.5-pro" : "gemini-2.5-flash"),
    async generateText(req) {
      capturedRequests.push(req);
      return {
        model: this.resolveModel(req.modelTier),
        content: `Assistant reply to: ${req.userMessage}`,
        usage: { promptTokens: 90, completionTokens: 24, totalTokens: 114 },
        latencyMs: 35,
      };
    },
    async *streamText(req): AsyncGenerator<AiStreamChunk> {
      capturedRequests.push(req);
      yield { type: "delta", text: "Hello " };
      yield { type: "delta", text: "Alex!" };
      yield {
        type: "done",
        response: {
          model: this.resolveModel(req.modelTier),
          content: "Hello Alex!",
          usage: { promptTokens: 70, completionTokens: 10, totalTokens: 80 },
          latencyMs: 20,
        },
      };
    },
  };

  const logStream = new PassThrough();
  if (options?.captureLogs) {
    logStream.on("data", (chunk: Buffer) => {
      options.captureLogs?.push(chunk.toString("utf8"));
    });
  }

  const logger = options?.captureLogs
    ? pino(
        {
          level: "info",
          redact: {
            paths: ["*.geminiApiKey", "*.prompt", "*.content", "*.message"],
            censor: "[REDACTED]",
          },
        },
        logStream,
      )
    : pino({ level: "silent" });

  const authRepo: UserProfileRepositoryPort = {
    findByClerkUserId: async (clerkId) => (clerkId === USER_B.clerkUserId ? USER_B : USER_A),
    upsertFromClerkIdentity: async (identity) =>
      identity.clerkUserId === USER_B.clerkUserId ? USER_B : USER_A,
  };

  const env = parseEnv({
    NODE_ENV: "test",
    AI_RATE_LIMIT_MAX_REQUESTS: String(options?.aiRateLimitMaxRequests ?? 50),
  });

  const contextRetrieverRepository: ContextRetrieverRepositoryPort = {
    async fetchDomainCandidates(userId, timezone) {
      return {
        profile: {
          userId,
          displayName: userId === USER_B.userId ? USER_B.displayName : USER_A.displayName,
          timezone,
          workHoursStart: "09:00",
          workHoursEnd: "17:30",
          focusAreas: ["Work", "Health"],
          localDate: "2026-12-23",
        },
        tasks: [
          {
            id: "task-arch-1",
            title: "Prepare Q1 Architecture",
            status: "TODO",
            priority: "HIGH",
            dueAt: "2026-12-23T15:00:00.000Z",
            estimatedMinutes: 60,
            projectTitle: "LifeOS",
            tags: ["architecture"],
            isOverdue: false,
            isDueToday: true,
          },
        ],
        goals: [
          {
            id: "goal-1",
            title: "Ship LifeOS v1",
            category: "Work",
            timeframe: "QUARTERLY",
            confidence: "ON_TRACK",
            progressPercentage: 70,
            targetDate: "2026-12-31",
          },
        ],
        habits: [
          {
            id: "habit-1",
            title: "Deep work block",
            preferredWindow: "MORNING",
            completedToday: false,
            currentStreak: 5,
            completionRate30d: 85,
          },
        ],
        calendarEvents: [],
      };
    },
  };

  const knowledgeVectorStore: KnowledgeVectorStorePort = {
    async replaceNoteChunks() {},
    async deleteNoteChunks() {},
    async findNoteChunkHashes() {
      return [];
    },
    async findCandidateChunks() {
      return [];
    },
    async fetchUserNotesForIndexing() {
      return [];
    },
  };

  const app = createApp({
    env,
    logger,
    checkDatabase: async () => true,
    userProfileRepository: authRepo,
    aiRepository: aiRepo,
    aiProvider,
    contextRetrieverRepository,
    knowledgeVectorStore,
    resolveClerkAuth: (req) => {
      const header = req.header("x-test-clerk-user");
      if (!header) return null;
      return { clerkUserId: header, sessionId: "sess_test" };
    },
  });

  return { app, aiRepo, capturedRequests };
}

describe("AI Chat Integration (POST /api/v1/ai/chat)", () => {
  it("rejects unauthenticated requests with 401 and invalid input with 400", async () => {
    const { app } = setupTestApp();

    const unauthRes = await request(app)
      .post("/api/v1/ai/chat")
      .send({ message: "Plan my morning" });
    expect(unauthRes.status).toBe(401);

    const badInputRes = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "   " });
    expect(badInputRes.status).toBe(400);
    expect(badInputRes.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("maintains per-user conversation history, injects context, tracks tokens, and prevents IDOR", async () => {
    const logs: string[] = [];
    const { app, aiRepo, capturedRequests } = setupTestApp({ captureLogs: logs });

    const firstTurn = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({
        message: "SECRET_USER_PROMPT_FIRST_TURN",
        modelTier: "reasoning",
      });

    expect(firstTurn.status).toBe(200);
    expect(firstTurn.body.data.model).toBe("gemini-2.5-pro");
    expect(firstTurn.body.data.usage).toEqual({
      promptTokens: 90,
      completionTokens: 24,
      totalTokens: 114,
    });
    expect(capturedRequests[0]?.systemInstruction).toContain("Prepare Q1 Architecture");
    expect(capturedRequests[0]?.history).toEqual([]);

    const conversationId = firstTurn.body.data.conversationId as string;

    const secondTurn = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({
        conversationId,
        message: "Now break that down",
        modelTier: "fast",
      });

    expect(secondTurn.status).toBe(200);
    expect(secondTurn.body.data.model).toBe("gemini-2.5-flash");
    expect(capturedRequests[1]?.history).toEqual([
      { role: "user", content: "SECRET_USER_PROMPT_FIRST_TURN" },
      { role: "assistant", content: "Assistant reply to: SECRET_USER_PROMPT_FIRST_TURN" },
    ]);

    expect(aiRepo.runs).toHaveLength(2);
    expect(aiRepo.runs[0]?.status).toBe("COMPLETED");
    expect(aiRepo.runs[0]?.promptTokens).toBe(90);

    // IDOR negative test: User B cannot chat into or read User A's conversation
    const idorChatRes = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_B.clerkUserId)
      .send({ conversationId, message: "Hijack" });
    expect(idorChatRes.status).toBe(404);

    const idorHistoryRes = await request(app)
      .get(`/api/v1/ai/conversations/${conversationId}/messages`)
      .set("x-test-clerk-user", USER_B.clerkUserId);
    expect(idorHistoryRes.status).toBe(404);

    // Privacy check: raw prompt text is not logged in AI audit logs
    const joinedLogs = logs.join("\n");
    expect(joinedLogs).toContain("ai.chat.completed");
    expect(joinedLogs).toContain('"promptTokens":90');
    expect(joinedLogs).not.toContain("SECRET_USER_PROMPT_FIRST_TURN");
  });

  it("streams SSE frames cleanly when stream=true", async () => {
    const { app, aiRepo } = setupTestApp();

    const res = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Greet me", stream: true });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.text).toContain("event: status");
    expect(res.text).toContain('event: token\ndata: {"delta":"Hello "}');
    expect(res.text).toContain('event: token\ndata: {"delta":"Alex!"}');
    expect(res.text).toContain("event: done");
    expect(aiRepo.runs[0]?.status).toBe("COMPLETED");
    expect(aiRepo.runs[0]?.promptTokens).toBe(70);
  });

  it("returns 503 AI_UNAVAILABLE and marks AgentRun FAILED when Gemini provider fails", async () => {
    const failingProvider: AiTextProvider = {
      providerName: "google-gemini",
      resolveModel: () => "gemini-2.5-flash",
      generateText: vi.fn().mockRejectedValue(
        new AiProviderError({
          code: "AI_NOT_CONFIGURED",
          message: "Gemini API key is not configured on the server",
          statusCode: 503,
          retryable: false,
        }),
      ),
      async *streamText() {
        yield { type: "delta", text: "" };
      },
    };

    const { app, aiRepo } = setupTestApp({ aiProvider: failingProvider });

    const res = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Help me prioritize" });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("AI_UNAVAILABLE");
    expect(aiRepo.runs[0]?.status).toBe("FAILED");
    expect(aiRepo.runs[0]?.errorCode).toBe("AI_NOT_CONFIGURED");
  });

  it("enforces per-user AI rate limiting with 429", async () => {
    const { app } = setupTestApp({ aiRateLimitMaxRequests: 2 });

    const r1 = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "One" });
    const r2 = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Two" });
    const r3 = await request(app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Three" });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe("RATE_LIMITED");
  });
});
