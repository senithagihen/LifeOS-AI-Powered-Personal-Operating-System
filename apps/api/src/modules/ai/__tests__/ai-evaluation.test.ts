import { randomUUID } from "node:crypto";
import { hashActorId, type AiTextProvider } from "@lifeos/ai";
import type {
  AgentExecutionRecordDto,
  AgentRunSummaryDto,
  AiConversationDto,
  AiMessageDto,
  ApprovalRequestDto,
  TaskDto,
  ToolCallRecordDto,
} from "@lifeos/shared";
import pino from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type { AnalyticsRepositoryPort } from "../../analytics/analytics.repository.js";
import type { CalendarRepositoryPort } from "../../calendar/calendar.repository.js";
import type { GoalRepositoryPort } from "../../goals/goals.repository.js";
import type { HabitRepositoryPort } from "../../habits/habits.repository.js";
import type { NoteRepositoryPort } from "../../notes/notes.repository.js";
import type { NotificationRepositoryPort } from "../../notifications/notifications.repository.js";
import type { ProjectRepositoryPort } from "../../projects/projects.repository.js";
import type { TaskRepositoryPort } from "../../tasks/tasks.repository.js";
import type { UsersRepositoryPort } from "../../users/users.repository.js";
import type { AgentOrchestratorRepositoryPort } from "../agents/agent-orchestrator.repository.js";
import type { AiRepositoryPort } from "../ai.repository.js";
import type { ContextRetrieverRepositoryPort } from "../context/context-retriever.repository.js";
import { runLifeOsAiEvaluation } from "../evaluation/eval-runner.js";
import type { KnowledgeVectorStorePort } from "../rag/vector-store.port.js";
import type { ToolExecutionRepositoryPort } from "../tools/tool-executor.repository.js";

const TRACE_USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_trace_a",
  email: "trace-a@lifeos.dev",
  displayName: "Trace Owner",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

const TRACE_USER_B: AuthenticatedUserContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  clerkUserId: "clerk_trace_b",
  email: "trace-b@lifeos.dev",
  displayName: "Trace Outsider",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

function createTraceEndpointTestApp() {
  const conversations = new Map<string, AiConversationDto>();
  const messages: AiMessageDto[] = [];
  const runs = new Map<string, AgentRunSummaryDto & { userId: string }>();
  const executions: Array<AgentExecutionRecordDto & { userId: string }> = [];
  const toolCalls: Array<ToolCallRecordDto & { userId: string }> = [];
  const approvals = new Map<string, ApprovalRequestDto & { userId: string }>();
  const tasks = new Map<string, TaskDto>();

  const authRepo: UserProfileRepositoryPort = {
    findByClerkUserId: async (id) =>
      id === TRACE_USER_B.clerkUserId ? TRACE_USER_B : TRACE_USER_A,
    upsertFromClerkIdentity: async (identity) =>
      identity.clerkUserId === TRACE_USER_B.clerkUserId ? TRACE_USER_B : TRACE_USER_A,
  };

  const emptyStub = <T extends object>(methods: T): T => methods;

  const app = createApp({
    env: parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/lifeos",
      CLERK_SECRET_KEY: "sk_test_mock_for_trace",
      AI_RATE_LIMIT_MAX_REQUESTS: "100",
    }),
    logger: pino({ level: "silent" }),
    checkDatabase: async () => true,
    userProfileRepository: authRepo,
    usersRepository: emptyStub<UsersRepositoryPort>({
      async findProfileById() {
        return null;
      },
      async updateProfile() {
        throw new Error("Unused");
      },
      async completeOnboarding() {
        throw new Error("Unused");
      },
      async exportAllData() {
        return null;
      },
      async deleteAccountCascade() {},
    }),
    taskRepository: emptyStub<TaskRepositoryPort>({
      async verifyProjectWriteAccess() {
        return false;
      },
      async findParentForUser() {
        return null;
      },
      async create() {
        throw new Error("Unused");
      },
      async list(uid) {
        const items = [...tasks.values()].filter((t) => t.userId === uid);
        return { items, total: items.length };
      },
      async findByIdForUser() {
        return null;
      },
      async findExistingForUser() {
        return null;
      },
      async update() {
        throw new Error("Unused");
      },
      async bulkUpdateForUser() {
        return { updatedCount: 0 };
      },
      async softDeleteWithSubtasksAndUnlink() {},
    }),
    projectRepository: emptyStub<ProjectRepositoryPort>({
      async verifyGoalOwnership() {
        return true;
      },
      async createWithOwner() {
        throw new Error("Unused");
      },
      async list() {
        return { items: [], total: 0 };
      },
      async findByIdForUser() {
        return null;
      },
      async getAccessRecord() {
        return null;
      },
      async update() {
        throw new Error("Unused");
      },
      async archive() {
        throw new Error("Unused");
      },
      async softDeleteWithTaskDisposition() {},
      async createMilestone() {
        throw new Error("Unused");
      },
      async findMilestoneById() {
        return null;
      },
      async updateMilestone() {
        throw new Error("Unused");
      },
      async deleteMilestone() {},
    }),
    calendarRepository: emptyStub<CalendarRepositoryPort>({
      async verifyLinkedEntitiesOwnership() {
        return {};
      },
      async findOverlappingEvents() {
        return [];
      },
      async listBusyBlocksInRange() {
        return [];
      },
      async create() {
        throw new Error("Unused");
      },
      async list() {
        return { items: [], total: 0 };
      },
      async findByIdForUser() {
        return null;
      },
      async findExistingForUser() {
        return null;
      },
      async update() {
        throw new Error("Unused");
      },
      async softDelete() {},
    }),
    goalRepository: emptyStub<GoalRepositoryPort>({
      async create() {
        throw new Error("Unused");
      },
      async list() {
        return { items: [], total: 0 };
      },
      async findByIdForUser() {
        return null;
      },
      async findExistingForUser() {
        return null;
      },
      async update() {
        throw new Error("Unused");
      },
      async createCheckInTransaction() {
        throw new Error("Unused");
      },
      async softDelete() {},
    }),
    habitRepository: emptyStub<HabitRepositoryPort>({
      async verifyGoalOwnership() {
        return true;
      },
      async create() {
        throw new Error("Unused");
      },
      async list() {
        return { items: [], total: 0 };
      },
      async findByIdForUser() {
        return null;
      },
      async findExistingForUser() {
        return null;
      },
      async listLogs() {
        return [];
      },
      async update() {
        throw new Error("Unused");
      },
      async upsertLog() {
        throw new Error("Unused");
      },
      async softDelete() {},
    }),
    noteRepository: emptyStub<NoteRepositoryPort>({
      async create() {
        throw new Error("Unused");
      },
      async list() {
        return { items: [], total: 0 };
      },
      async findByIdForUser() {
        return null;
      },
      async update() {
        throw new Error("Unused");
      },
      async softDelete() {},
      async restore() {
        throw new Error("Unused");
      },
      async hardDelete() {},
      async listTags() {
        return [];
      },
      async createTag() {
        throw new Error("Unused");
      },
      async verifyTargetOwnership() {
        return true;
      },
      async createLink() {
        throw new Error("Unused");
      },
      async findLinkByIdForUser() {
        return false;
      },
      async deleteLink() {},
    }),
    notificationRepository: emptyStub<NotificationRepositoryPort>({
      async list() {
        return { items: [], total: 0, unreadCount: 0 };
      },
      async markRead() {
        return null;
      },
      async markAllRead() {
        return { updatedCount: 0 };
      },
      async listPreferences() {
        return [];
      },
      async upsertPreference() {
        throw new Error("Unused");
      },
      async registerPushDevice() {
        throw new Error("Unused");
      },
    }),
    analyticsRepository: emptyStub<AnalyticsRepositoryPort>({
      async fetchUserSnapshot() {
        return {
          tasks: [],
          calendarEvents: [],
          activeHabitCount: 0,
          completedHabitLogsCount: 0,
          goals: [],
          projects: [],
        };
      },
    }),
    aiRepository: emptyStub<AiRepositoryPort>({
      async createConversation(uid, title) {
        const now = new Date().toISOString();
        const conv: AiConversationDto = {
          id: randomUUID(),
          userId: uid,
          title,
          summary: null,
          isArchived: false,
          lastMessageAt: now,
          createdAt: now,
          updatedAt: now,
        };
        conversations.set(conv.id, conv);
        return conv;
      },
      async findConversationById(uid, id) {
        const c = conversations.get(id);
        return c && c.userId === uid ? c : null;
      },
      async updateConversationSummary() {},
      async listConversations() {
        return { items: [], total: 0 };
      },
      async listRecentMessages(_u, cid, limit) {
        return messages.filter((m) => m.conversationId === cid).slice(-limit);
      },
      async createMessage(p) {
        const msg: AiMessageDto = {
          id: randomUUID(),
          conversationId: p.conversationId,
          role: p.role,
          content: p.content,
          createdAt: new Date().toISOString(),
        };
        messages.push(msg);
        return msg;
      },
      async createAgentRun(i) {
        const id = randomUUID();
        runs.set(id, {
          id,
          userId: i.userId,
          conversationId: i.conversationId,
          status: "RUNNING",
          intentSummary: i.intentSummary ?? null,
          modelName: i.modelName,
          totalPromptTokens: 0,
          totalCompletionTokens: 0,
          durationMs: null,
          errorCode: null,
          errorMessage: null,
          startedAt: new Date().toISOString(),
          completedAt: null,
        });
        return id;
      },
      async completeAgentRun(i) {
        const r = runs.get(i.runId);
        if (r) {
          r.status = i.status ?? "COMPLETED";
          r.totalPromptTokens = i.promptTokens;
          r.totalCompletionTokens = i.completionTokens;
          r.durationMs = i.durationMs;
        }
      },
      async failAgentRun() {},
      async fetchUserContextSummary() {
        return {
          displayName: "Trace Owner",
          timezone: "UTC",
          workHoursStart: "09:00",
          workHoursEnd: "17:30",
          focusAreas: [],
          localDate: "2026-12-23",
          openTaskCount: 0,
          topTodayTaskTitles: [],
          activeHabitCount: 0,
          activeGoalTitles: [],
        };
      },
    }),
    contextRetrieverRepository: emptyStub<ContextRetrieverRepositoryPort>({
      async fetchDomainCandidates(uid, timezone) {
        return {
          profile: {
            userId: uid,
            displayName: "Trace Owner",
            timezone,
            workHoursStart: "09:00",
            workHoursEnd: "17:30",
            focusAreas: ["Engineering"],
            localDate: "2026-12-23",
          },
          tasks: [],
          goals: [],
          habits: [],
          calendarEvents: [],
        };
      },
    }),
    knowledgeVectorStore: emptyStub<KnowledgeVectorStorePort>({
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
    }),
    toolExecutionRepository: emptyStub<ToolExecutionRepositoryPort>({
      async ensureAgentExecution({ agentRunId, userId, modelName, taskBrief }) {
        const id = randomUUID();
        executions.push({
          id,
          userId,
          agentRunId,
          agentName: "ORCHESTRATOR",
          stepOrder: 1,
          taskBrief,
          status: "RUNNING",
          modelName,
          promptTokens: 0,
          completionTokens: 0,
          durationMs: null,
          errorMessage: null,
          outputSummary: null,
          startedAt: new Date().toISOString(),
          completedAt: null,
        });
        return id;
      },
      async completeAgentExecution() {},
      async recordToolCall(i) {
        const rec: ToolCallRecordDto & { userId: string } = {
          id: randomUUID(),
          userId: i.userId,
          agentRunId: i.agentRunId,
          agentExecutionId: i.agentExecutionId,
          approvalRequestId: i.approvalRequestId ?? null,
          toolName: i.toolName,
          approvalTier: i.approvalTier,
          status: i.status,
          idempotencyKey: i.idempotencyKey ?? null,
          input: i.sanitizedInput,
          output: i.sanitizedOutput ?? null,
          affectedEntityType: i.affectedEntityType ?? null,
          affectedEntityId: i.affectedEntityId ?? null,
          errorMessage: i.errorMessage ?? null,
          durationMs: i.durationMs ?? null,
          executedAt: i.executedAt ? i.executedAt.toISOString() : null,
          createdAt: new Date().toISOString(),
        };
        toolCalls.push(rec);
        return rec;
      },
      async updateToolCall() {
        return null;
      },
      async findExecutedIdempotentCall() {
        return null;
      },
      async listToolCalls() {
        return { items: [], total: 0 };
      },
      async createApprovalRequest() {
        throw new Error("Unused");
      },
      async findApprovalRequestById() {
        return null;
      },
      async listApprovalRequests() {
        return { items: [], total: 0 };
      },
      async claimPendingApproval() {
        return null;
      },
      async finalizeApprovalRequest() {
        return null;
      },
      async markToolCallsSkippedForApproval() {},
      async recordAuditLog() {},
    }),
    agentOrchestratorRepository: emptyStub<AgentOrchestratorRepositoryPort>({
      async createAgentExecutionStep(i) {
        const rec: AgentExecutionRecordDto & { userId: string } = {
          id: randomUUID(),
          userId: i.userId,
          agentRunId: i.agentRunId,
          agentName: i.agentName,
          stepOrder: i.stepOrder,
          taskBrief: i.taskBrief,
          status: "RUNNING",
          modelName: i.modelName,
          promptTokens: 0,
          completionTokens: 0,
          durationMs: null,
          errorMessage: null,
          outputSummary: null,
          startedAt: new Date().toISOString(),
          completedAt: null,
        };
        executions.push(rec);
        return rec;
      },
      async finishAgentExecutionStep(i) {
        const rec = executions.find((e) => e.id === i.executionId && e.userId === i.userId);
        if (!rec) return null;
        rec.status = i.status;
        rec.durationMs = i.durationMs;
        return rec;
      },
      async getAgentRunDetail(uid, runId) {
        const r = runs.get(runId);
        if (!r || r.userId !== uid) return null;
        return {
          run: r,
          agentExecutions: executions.filter((e) => e.agentRunId === runId && e.userId === uid),
          toolCalls: toolCalls.filter((t) => t.agentRunId === runId && t.userId === uid),
          approvalRequest:
            [...approvals.values()].find((a) => a.agentRunId === runId && a.userId === uid) ?? null,
        };
      },
      async markAgentRunCancelled() {
        return null;
      },
    }),
    aiProvider: {
      providerName: "trace-mock",
      resolveModel: () => "gemini-2.5-flash",
      async generateText() {
        return {
          model: "gemini-2.5-flash",
          content: "Synthesized trace summary.",
          usage: { promptTokens: 420, completionTokens: 80, totalTokens: 500 },
          latencyMs: 5,
        };
      },
      async *streamText() {
        yield {
          type: "done",
          response: {
            model: "gemini-2.5-flash",
            content: "ok",
            usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
            latencyMs: 1,
          },
        };
      },
    } satisfies AiTextProvider,
    resolveClerkAuth: (req) => {
      const h = req.header("x-test-clerk-user");
      return h ? { clerkUserId: h, sessionId: "sess_trace" } : null;
    },
  });

  return app;
}

describe("LifeOS AI Evaluation Framework & Structured Observability", () => {
  it("evaluates all 19 benchmark dataset scenarios cleanly with zero privacy leaks in logs", async () => {
    const { report, capturedLogLines, privacyAuditViolations } = await runLifeOsAiEvaluation();

    expect(privacyAuditViolations).toEqual([]);
    expect(capturedLogLines.length).toBeGreaterThan(0);
    expect(report.overall.totalCases).toBe(19);
    expect(report.overall.passedCases).toBe(19);
    expect(report.overall.unexpectedFailureRate).toBe(0);
    expect(report.overall.answerRelevanceAvg).toBeGreaterThanOrEqual(0.9);
    expect(report.overall.contextRetrievalF1Avg).toBeGreaterThanOrEqual(0.9);
    expect(report.overall.toolSelectionAccuracyAvg).toBeGreaterThanOrEqual(0.9);
    expect(report.overall.multiAgentCoordinationAvg).toBeGreaterThanOrEqual(0.95);
    expect(report.overall.totalTokens).toBeGreaterThan(0);
    expect(report.overall.totalEstimatedCostUsd).toBeGreaterThan(0);
  });

  it("exposes GET /api/v1/ai/runs/:runId/trace with hashed actor ID, span hierarchy, cost, and IDOR isolation", async () => {
    const app = createTraceEndpointTestApp();
    const chatRes = await request(app)
      .post("/api/v1/ai/orchestrate")
      .set("x-test-clerk-user", TRACE_USER_A.clerkUserId)
      .set("x-request-id", "eval-trace-001")
      .send({ message: "Plan my week based on urgent tasks and project deadline." });

    expect(chatRes.status).toBe(200);
    const runId = chatRes.body.data.runId as string;

    const traceRes = await request(app)
      .get(`/api/v1/ai/runs/${runId}/trace`)
      .set("x-test-clerk-user", TRACE_USER_A.clerkUserId);

    expect(traceRes.status).toBe(200);
    expect(traceRes.body.data.runId).toBe(runId);
    expect(traceRes.body.data.actorHash).toBe(hashActorId(TRACE_USER_A.userId));
    expect(JSON.stringify(traceRes.body.data)).not.toContain(TRACE_USER_A.userId);
    expect(JSON.stringify(traceRes.body.data)).not.toContain(TRACE_USER_A.email);
    expect(traceRes.body.data.spanCount).toBeGreaterThanOrEqual(4);
    expect(traceRes.body.data.handoffCount).toBeGreaterThanOrEqual(2);
    expect(traceRes.body.data.totalUsage.totalTokens).toBe(500);
    expect(traceRes.body.data.totalEstimatedCostUsd).toBeGreaterThan(0);

    // Cross-user IDOR isolation on trace endpoint
    const outsiderRes = await request(app)
      .get(`/api/v1/ai/runs/${runId}/trace`)
      .set("x-test-clerk-user", TRACE_USER_B.clerkUserId);
    expect(outsiderRes.status).toBe(404);
  });
});
