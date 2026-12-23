import { randomUUID } from "node:crypto";
import { type AiGenerateRequest, type AiStreamChunk, type AiTextProvider } from "@lifeos/ai";
import type {
  AgentExecutionRecordDto,
  AgentRunStatus,
  AgentRunSummaryDto,
  AiConversationDto,
  AiMessageDto,
  ApprovalRequestDto,
  ApprovalStatus,
  CalendarEventDto,
  GoalDto,
  HabitDto,
  NoteDto,
  ProjectDto,
  ProposedToolActionDto,
  TaskDto,
  ToolCallRecordDto,
  ToolCallStatus,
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
import { CalendarService } from "../../calendar/calendar.service.js";
import type { GoalRepositoryPort } from "../../goals/goals.repository.js";
import { GoalsService } from "../../goals/goals.service.js";
import type { HabitRepositoryPort } from "../../habits/habits.repository.js";
import type { NoteRepositoryPort } from "../../notes/notes.repository.js";
import type { ProjectRepositoryPort } from "../../projects/projects.repository.js";
import { ProjectsService } from "../../projects/projects.service.js";
import type { TaskRepositoryPort } from "../../tasks/tasks.repository.js";
import { TasksService } from "../../tasks/tasks.service.js";
import type { AgentOrchestratorRepositoryPort } from "../agents/agent-orchestrator.repository.js";
import type { AiRepositoryPort } from "../ai.repository.js";
import type { ContextRetrieverRepositoryPort } from "../context/context-retriever.repository.js";
import type { KnowledgeVectorStorePort } from "../rag/vector-store.port.js";
import type {
  CreateAuditLogInput,
  ToolExecutionRepositoryPort,
} from "../tools/tool-executor.repository.js";

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_multi_a",
  email: "a@lifeos.dev",
  displayName: "Alex Rivera",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

const USER_B: AuthenticatedUserContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  clerkUserId: "clerk_multi_b",
  email: "b@lifeos.dev",
  displayName: "Blake Kim",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

function createMultiAgentTestHarness(options?: {
  geminiDelayMs?: number;
  failingNoteRead?: boolean;
  onGeminiInvoked?: () => void;
}) {
  const tasks = new Map<string, TaskDto>();
  const projects = new Map<string, ProjectDto>();
  const events = new Map<string, CalendarEventDto>();
  const goals = new Map<string, GoalDto>();
  const habits = new Map<string, HabitDto>();
  const notes = new Map<string, NoteDto>();

  const conversations = new Map<string, AiConversationDto>();
  const messages: AiMessageDto[] = [];
  const runs = new Map<string, AgentRunSummaryDto & { userId: string }>();
  const agentExecutions: Array<AgentExecutionRecordDto & { userId: string }> = [];
  const toolCalls: Array<ToolCallRecordDto & { userId: string }> = [];
  const approvals = new Map<string, ApprovalRequestDto & { userId: string }>();
  const auditLogs: CreateAuditLogInput[] = [];
  const capturedLlmRequests: AiGenerateRequest[] = [];

  const taskRepo: TaskRepositoryPort = {
    async verifyProjectWriteAccess(projectId, userId) {
      return projects.get(projectId)?.userId === userId;
    },
    async findParentForUser() {
      return null;
    },
    async create(userId, input, resolvedProjectId) {
      const now = new Date().toISOString();
      const dto: TaskDto = {
        id: randomUUID(),
        userId,
        projectId: resolvedProjectId,
        parentTaskId: input.parentTaskId ?? null,
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? "TODO",
        priority: input.priority ?? "MEDIUM",
        dueAt: input.dueAt ?? null,
        scheduledDate: input.scheduledDate ?? null,
        estimatedMinutes: input.estimatedMinutes ?? null,
        completedAt: null,
        tags: input.tags ?? [],
        sortOrder: input.sortOrder ?? 0,
        createdAt: now,
        updatedAt: now,
      };
      tasks.set(dto.id, dto);
      return dto;
    },
    async list(userId, _tz, query) {
      const items = [...tasks.values()].filter((t) => t.userId === userId);
      return { items: items.slice(0, query.limit), total: items.length };
    },
    async findByIdForUser(taskId, userId) {
      const t = tasks.get(taskId);
      return t && t.userId === userId ? t : null;
    },
    async findExistingForUser(taskId, userId) {
      const t = tasks.get(taskId);
      if (!t || t.userId !== userId) return null;
      return { id: t.id, userId: t.userId, status: t.status, completedAt: null };
    },
    async update() {
      throw new Error("Unused");
    },
    async bulkUpdateForUser() {
      return { updatedCount: 0 };
    },
    async softDeleteWithSubtasksAndUnlink() {},
  };

  const projectRepo: ProjectRepositoryPort = {
    async verifyGoalOwnership() {
      return true;
    },
    async createWithOwner(userId, input) {
      const now = new Date().toISOString();
      const dto: ProjectDto = {
        id: randomUUID(),
        userId,
        goalId: input.goalId ?? null,
        title: input.title,
        description: input.description ?? null,
        status: input.status ?? "PLANNING",
        targetStartDate: input.targetStartDate ?? null,
        targetEndDate: input.targetEndDate ?? null,
        colorHex: null,
        icon: null,
        archivedAt: null,
        progress: {
          totalTasks: 0,
          completedTasks: 0,
          totalMilestones: 0,
          completedMilestones: 0,
          percentage: 40,
        },
        milestones: [],
        createdAt: now,
        updatedAt: now,
      };
      projects.set(dto.id, dto);
      return dto;
    },
    async list(userId) {
      const items = [...projects.values()].filter((p) => p.userId === userId);
      return { items, total: items.length };
    },
    async findByIdForUser(projectId, userId) {
      const p = projects.get(projectId);
      return p && p.userId === userId ? p : null;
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
  };

  const calendarRepo: CalendarRepositoryPort = {
    async verifyLinkedEntitiesOwnership(userId, links) {
      if (links.taskId && tasks.get(links.taskId)?.userId !== userId)
        return { missingEntity: "Task" };
      if (links.projectId && projects.get(links.projectId)?.userId !== userId)
        return { missingEntity: "Project" };
      return {};
    },
    async findOverlappingEvents(userId, startAt, endAt) {
      const s = startAt.getTime();
      const e = endAt.getTime();
      return [...events.values()]
        .filter(
          (ev) =>
            ev.userId === userId &&
            new Date(ev.startAt).getTime() < e &&
            new Date(ev.endAt).getTime() > s,
        )
        .map((ev) => ({ id: ev.id, title: ev.title, startAt: ev.startAt, endAt: ev.endAt }));
    },
    async listBusyBlocksInRange(userId, rangeStart, rangeEnd) {
      return [...events.values()]
        .filter(
          (ev) =>
            ev.userId === userId &&
            new Date(ev.startAt).getTime() < rangeEnd.getTime() &&
            new Date(ev.endAt).getTime() > rangeStart.getTime(),
        )
        .map((ev) => ({ startAt: new Date(ev.startAt), endAt: new Date(ev.endAt) }));
    },
    async create(userId, input, conflicts) {
      const now = new Date().toISOString();
      const dto: CalendarEventDto = {
        id: randomUUID(),
        userId,
        taskId: input.taskId ?? null,
        projectId: input.projectId ?? null,
        habitId: input.habitId ?? null,
        title: input.title,
        description: input.description ?? null,
        startAt: input.startAt,
        endAt: input.endAt,
        isAllDay: input.isAllDay ?? false,
        eventType: input.eventType ?? "FOCUS",
        status: input.status ?? "SCHEDULED",
        location: input.location ?? null,
        conflicts,
        createdAt: now,
        updatedAt: now,
      };
      events.set(dto.id, dto);
      return dto;
    },
    async list(userId) {
      const items = [...events.values()].filter((e) => e.userId === userId);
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
    async softDelete() {},
  };

  const goalRepo: GoalRepositoryPort = {
    async create(userId, input) {
      const now = new Date().toISOString();
      const dto: GoalDto = {
        id: randomUUID(),
        userId,
        title: input.title,
        motivation: input.motivation ?? null,
        category: input.category ?? "PERSONAL",
        timeframe: input.timeframe ?? "QUARTERLY",
        targetDate: input.targetDate ?? null,
        metricType: input.metricType ?? "PROJECT_ROLLUP",
        startValue: input.startValue ?? null,
        targetValue: input.targetValue ?? null,
        currentValue: input.currentValue ?? null,
        unit: input.unit ?? null,
        confidence: input.confidence ?? "ON_TRACK",
        status: "ACTIVE",
        progressPercentage: 35,
        linkedProjectCount: 0,
        linkedHabitCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      goals.set(dto.id, dto);
      return dto;
    },
    async list(userId) {
      const items = [...goals.values()].filter((g) => g.userId === userId);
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
    async softDelete() {},
    async createCheckInTransaction() {
      throw new Error("Unused");
    },
  };

  const habitRepo: HabitRepositoryPort = {
    async verifyGoalOwnership() {
      return true;
    },
    async create() {
      throw new Error("Unused");
    },
    async list(userId) {
      const items = [...habits.values()].filter((h) => h.userId === userId);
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
    async softDelete() {},
    async upsertLog() {
      throw new Error("Unused");
    },
    async listLogs() {
      return [];
    },
  };

  const noteRepo: NoteRepositoryPort = {
    async create() {
      throw new Error("Unused");
    },
    async list(userId) {
      if (options?.failingNoteRead) {
        throw new Error("Knowledge store temporary failure");
      }
      const items = [...notes.values()].filter((n) => n.userId === userId);
      return { items, total: items.length };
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
  };

  const analyticsRepo: AnalyticsRepositoryPort = {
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
  };

  const aiRepo: AiRepositoryPort = {
    async createConversation(userId, title) {
      const now = new Date().toISOString();
      const conv: AiConversationDto = {
        id: randomUUID(),
        userId,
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
    async findConversationById(userId, conversationId) {
      const c = conversations.get(conversationId);
      return c && c.userId === userId ? c : null;
    },
    async updateConversationSummary() {},
    async listConversations(userId, page, limit) {
      const owned = [...conversations.values()].filter((c) => c.userId === userId);
      const start = (page - 1) * limit;
      return { items: owned.slice(start, start + limit), total: owned.length };
    },
    async listRecentMessages(_userId, conversationId, limit) {
      return messages.filter((m) => m.conversationId === conversationId).slice(-limit);
    },
    async createMessage(params) {
      const msg: AiMessageDto = {
        id: randomUUID(),
        conversationId: params.conversationId,
        role: params.role,
        content: params.content,
        createdAt: new Date().toISOString(),
      };
      messages.push(msg);
      return msg;
    },
    async createAgentRun(input) {
      const id = randomUUID();
      runs.set(id, {
        id,
        userId: input.userId,
        conversationId: input.conversationId,
        status: "RUNNING",
        intentSummary: input.intentSummary ?? null,
        modelName: input.modelName,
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
    async completeAgentRun(input) {
      const r = runs.get(input.runId);
      if (r) {
        r.status = input.status ?? "COMPLETED";
        r.totalPromptTokens = input.promptTokens;
        r.totalCompletionTokens = input.completionTokens;
        r.durationMs = input.durationMs;
        r.completedAt = input.status === "COMPLETED" ? new Date().toISOString() : null;
      }
    },
    async failAgentRun(input) {
      const r = runs.get(input.runId);
      if (r) {
        r.status = "FAILED";
        r.errorCode = input.errorCode;
        r.errorMessage = input.errorMessage;
        r.durationMs = input.durationMs;
        r.completedAt = new Date().toISOString();
      }
    },
    async fetchUserContextSummary() {
      return {
        displayName: "Alex Rivera",
        timezone: "UTC",
        workHoursStart: "09:00",
        workHoursEnd: "17:30",
        focusAreas: ["Work", "Health"],
        localDate: "2026-12-23",
        openTaskCount: 3,
        topTodayTaskTitles: [],
        activeHabitCount: 0,
        activeGoalTitles: [],
      };
    },
  };

  const toolExecRepo: ToolExecutionRepositoryPort = {
    async ensureAgentExecution({ agentRunId, userId, modelName, taskBrief }) {
      const id = randomUUID();
      agentExecutions.push({
        id,
        userId,
        agentRunId,
        agentName: "ORCHESTRATOR",
        stepOrder: agentExecutions.length + 1,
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
    async recordToolCall(input) {
      const rec = {
        id: randomUUID(),
        userId: input.userId,
        agentRunId: input.agentRunId,
        agentExecutionId: input.agentExecutionId,
        approvalRequestId: input.approvalRequestId ?? null,
        toolName: input.toolName,
        approvalTier: input.approvalTier,
        status: input.status,
        idempotencyKey: input.idempotencyKey ?? null,
        input: input.sanitizedInput,
        output: input.sanitizedOutput ?? null,
        affectedEntityType: input.affectedEntityType ?? null,
        affectedEntityId: input.affectedEntityId ?? null,
        errorMessage: input.errorMessage ?? null,
        durationMs: input.durationMs ?? null,
        executedAt: input.executedAt ? input.executedAt.toISOString() : null,
        createdAt: new Date().toISOString(),
      };
      toolCalls.push(rec);
      return rec;
    },
    async updateToolCall(input) {
      const found = toolCalls.find((t) => t.id === input.toolCallId && t.userId === input.userId);
      if (!found) return null;
      found.status = input.status;
      if (input.sanitizedOutput !== undefined) found.output = input.sanitizedOutput;
      if (input.affectedEntityType !== undefined)
        found.affectedEntityType = input.affectedEntityType;
      if (input.affectedEntityId !== undefined) found.affectedEntityId = input.affectedEntityId;
      if (input.errorMessage !== undefined) found.errorMessage = input.errorMessage;
      return found;
    },
    async findExecutedIdempotentCall(userId, toolName, idempotencyKey) {
      return (
        toolCalls.find(
          (t) =>
            t.userId === userId &&
            t.toolName === toolName &&
            t.idempotencyKey === idempotencyKey &&
            t.status === "EXECUTED",
        ) ?? null
      );
    },
    async listToolCalls(userId, query) {
      const filtered = toolCalls.filter((t) => t.userId === userId);
      return { items: filtered.slice(0, query.limit), total: filtered.length };
    },
    async createApprovalRequest(input) {
      const now = new Date().toISOString();
      const dto = {
        id: randomUUID(),
        userId: input.userId,
        conversationId: input.conversationId,
        agentRunId: input.agentRunId,
        status: "PENDING" as ApprovalStatus,
        summary: input.summary,
        actions: input.actions,
        executionIdempotencyKey: randomUUID(),
        expiresAt: input.expiresAt.toISOString(),
        decidedAt: null,
        executedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      approvals.set(dto.id, dto);
      for (const a of input.actions) {
        const tc = toolCalls.find((t) => t.id === a.toolCallId);
        if (tc) tc.approvalRequestId = dto.id;
      }
      const run = runs.get(input.agentRunId);
      if (run) run.status = "AWAITING_APPROVAL";
      return dto;
    },
    async findApprovalRequestById(userId, approvalId) {
      const found = approvals.get(approvalId);
      return found && found.userId === userId ? found : null;
    },
    async listApprovalRequests(userId, query) {
      const items = [...approvals.values()].filter((a) => a.userId === userId);
      return { items: items.slice(0, query.limit), total: items.length };
    },
    async claimPendingApproval({ userId, approvalId, nextStatus, decidedAt }) {
      const found = approvals.get(approvalId);
      if (!found || found.userId !== userId || found.status !== "PENDING") return null;
      found.status = nextStatus;
      found.decidedAt = decidedAt.toISOString();
      return found;
    },
    async finalizeApprovalRequest(params) {
      const found = approvals.get(params.approvalId);
      if (!found || found.userId !== params.userId) return null;
      found.status = params.status;
      found.actions = params.actions as ProposedToolActionDto[];
      found.executedAt = params.executedAt ? params.executedAt.toISOString() : null;
      const r = runs.get(params.agentRunId);
      if (r) {
        r.status = params.agentRunStatus as AgentRunStatus;
        r.completedAt = new Date().toISOString();
      }
      return found;
    },
    async markToolCallsSkippedForApproval(userId, approvalId, status) {
      for (const tc of toolCalls) {
        if (
          tc.approvalRequestId === approvalId &&
          tc.userId === userId &&
          tc.status === "PROPOSED"
        ) {
          tc.status = status as ToolCallStatus;
        }
      }
    },
    async recordAuditLog(input) {
      auditLogs.push(input);
    },
  };

  const orchRepo: AgentOrchestratorRepositoryPort = {
    async createAgentExecutionStep(input) {
      const row = {
        id: randomUUID(),
        userId: input.userId,
        agentRunId: input.agentRunId,
        agentName: input.agentName,
        stepOrder: input.stepOrder,
        taskBrief: input.taskBrief,
        status: "RUNNING" as const,
        modelName: input.modelName,
        promptTokens: 0,
        completionTokens: 0,
        durationMs: null,
        errorMessage: null,
        outputSummary: null,
        startedAt: new Date().toISOString(),
        completedAt: null,
      };
      agentExecutions.push(row);
      return row;
    },
    async finishAgentExecutionStep(input) {
      const found = agentExecutions.find(
        (e) => e.id === input.executionId && e.userId === input.userId,
      );
      if (!found) return null;
      found.status = input.status;
      found.durationMs = input.durationMs;
      found.promptTokens = input.promptTokens ?? 0;
      found.completionTokens = input.completionTokens ?? 0;
      found.outputSummary = input.outputSummary ?? null;
      found.errorMessage = input.errorMessage ?? null;
      found.completedAt = new Date().toISOString();
      return found;
    },
    async getAgentRunDetail(userId, runId) {
      const run = runs.get(runId);
      if (!run || run.userId !== userId) return null;
      const execs = agentExecutions
        .filter((e) => e.agentRunId === runId && e.userId === userId)
        .sort((a, b) => a.stepOrder - b.stepOrder);
      const tcs = toolCalls.filter((t) => t.agentRunId === runId && t.userId === userId);
      const approval =
        [...approvals.values()].find((a) => a.agentRunId === runId && a.userId === userId) ?? null;
      return { run, agentExecutions: execs, toolCalls: tcs, approvalRequest: approval };
    },
    async markAgentRunCancelled(userId, runId, durationMs) {
      const run = runs.get(runId);
      if (!run || run.userId !== userId) return null;
      run.status = "CANCELLED";
      run.errorCode = "RUN_CANCELLED";
      run.errorMessage = "Cancelled by user";
      run.durationMs = durationMs;
      run.completedAt = new Date().toISOString();
      return this.getAgentRunDetail(userId, runId);
    },
  };

  const aiProvider: AiTextProvider = {
    providerName: "mock-orchestrator-gemini",
    resolveModel: (tier) => (tier === "reasoning" ? "gemini-2.5-pro" : "gemini-2.5-flash"),
    async generateText(req) {
      capturedLlmRequests.push(req);
      options?.onGeminiInvoked?.();
      if (options?.geminiDelayMs) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, options.geminiDelayMs);
          req.abortSignal?.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              reject(new Error("Request aborted"));
            },
            { once: true },
          );
        });
      }
      return {
        model: this.resolveModel(req.modelTier),
        content:
          "Proposed next-week schedule prepared across your 3 unfinished tasks, 2 goals, and upcoming project deadline. Please review and approve the staged calendar blocks before execution.",
        usage: { promptTokens: 420, completionTokens: 65, totalTokens: 485 },
        latencyMs: 30,
      };
    },
    async *streamText(): AsyncGenerator<AiStreamChunk> {
      yield { type: "delta", text: "stream" };
      yield {
        type: "done",
        response: {
          model: "gemini-2.5-flash",
          content: "stream",
          usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
          latencyMs: 1,
        },
      };
    },
  };

  const authRepo: UserProfileRepositoryPort = {
    findByClerkUserId: async (clerkId) => (clerkId === USER_B.clerkUserId ? USER_B : USER_A),
    upsertFromClerkIdentity: async (identity) =>
      identity.clerkUserId === USER_B.clerkUserId ? USER_B : USER_A,
  };

  const contextRetrieverRepository: ContextRetrieverRepositoryPort = {
    async fetchDomainCandidates(userId, timezone) {
      return {
        profile: {
          userId,
          displayName: USER_A.displayName,
          timezone,
          workHoursStart: "09:00",
          workHoursEnd: "17:30",
          focusAreas: ["Engineering", "Health"],
          localDate: "2026-12-23",
        },
        tasks: [],
        goals: [],
        habits: [],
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
      if (options?.failingNoteRead) {
        throw new Error("Knowledge vector store temporary failure");
      }
      return [];
    },
    async fetchUserNotesForIndexing() {
      return [];
    },
  };

  const app = createApp({
    env: parseEnv({ NODE_ENV: "test", AI_RATE_LIMIT_MAX_REQUESTS: "100" }),
    logger: pino({ level: "silent" }),
    checkDatabase: async () => true,
    userProfileRepository: authRepo,
    taskRepository: taskRepo,
    projectRepository: projectRepo,
    calendarRepository: calendarRepo,
    goalRepository: goalRepo,
    habitRepository: habitRepo,
    noteRepository: noteRepo,
    analyticsRepository: analyticsRepo,
    aiRepository: aiRepo,
    aiProvider,
    contextRetrieverRepository,
    knowledgeVectorStore,
    toolExecutionRepository: toolExecRepo,
    agentOrchestratorRepository: orchRepo,
    resolveClerkAuth: (req) => {
      const header = req.header("x-test-clerk-user");
      if (!header) return null;
      return { clerkUserId: header, sessionId: "sess_multi_test" };
    },
  });

  const tasksService = new TasksService(taskRepo);
  const projectsService = new ProjectsService(projectRepo);
  const goalsService = new GoalsService(goalRepo);
  const calendarService = new CalendarService(calendarRepo);

  return {
    app,
    runs,
    events,
    capturedLlmRequests,
    tasksService,
    projectsService,
    goalsService,
    calendarService,
  };
}

describe("LifeOS Multi-Agent Orchestrator & End-to-End Workflows", () => {
  it('orchestrates "Organize my next week. I have three unfinished tasks, two personal goals and an upcoming project deadline." with single Gemini synthesis and approval gating', async () => {
    const h = createMultiAgentTestHarness();

    // Seed 1 upcoming project deadline, 3 unfinished tasks, 2 personal goals, and an existing calendar meeting
    const nextWeekDate = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const project = await h.projectsService.createProject(USER_A, {
      title: "Q1 Platform Launch",
      status: "ACTIVE",
      targetEndDate: nextWeekDate,
    });

    await h.tasksService.createTask(USER_A, {
      title: "Finalize database index benchmarks",
      status: "IN_PROGRESS",
      priority: "URGENT",
      estimatedMinutes: 90,
      projectId: project.id,
      tags: [],
      sortOrder: 0,
    });
    await h.tasksService.createTask(USER_A, {
      title: "Review PR security checklist",
      status: "TODO",
      priority: "HIGH",
      estimatedMinutes: 60,
      projectId: project.id,
      tags: [],
      sortOrder: 1,
    });
    await h.tasksService.createTask(USER_A, {
      title: "Update onboarding documentation",
      status: "TODO",
      priority: "MEDIUM",
      estimatedMinutes: 60,
      tags: [],
      sortOrder: 2,
    });

    await h.goalsService.createGoal(USER_A, {
      title: "Run 20km per week",
      category: "HEALTH",
      timeframe: "QUARTERLY",
      metricType: "NUMERIC",
      startValue: 0,
      targetValue: 20,
      confidence: "ON_TRACK",
    });
    await h.goalsService.createGoal(USER_A, {
      title: "Read 2 system design books",
      category: "LEARNING",
      timeframe: "QUARTERLY",
      metricType: "BOOLEAN",
      confidence: "ON_TRACK",
    });

    // Existing calendar block tomorrow 10:00-11:00 UTC that proposed schedule MUST NOT overlap
    const conflictStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
    conflictStart.setUTCHours(10, 0, 0, 0);
    const conflictEnd = new Date(conflictStart.getTime() + 60 * 60 * 1000);
    const existingMeeting = await h.calendarService.createEvent(USER_A, {
      title: "Weekly Engineering Sync",
      startAt: conflictStart.toISOString(),
      endAt: conflictEnd.toISOString(),
      isAllDay: false,
      eventType: "MEETING",
      status: "SCHEDULED",
    });

    const prompt =
      "Organize my next week. I have three unfinished tasks, two personal goals and an upcoming project deadline.";

    const res = await request(h.app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: prompt, modelTier: "reasoning" });

    expect(res.status).toBe(200);
    const data = res.body.data;

    // 1. Only a single Gemini synthesis call was made (no wasteful per-agent LLM calls)
    expect(h.capturedLlmRequests).toHaveLength(1);
    const sysInstruction = h.capturedLlmRequests[0]!.systemInstruction;
    expect(sysInstruction).toContain("Finalize database index benchmarks");
    expect(sysInstruction).toContain("Q1 Platform Launch");
    expect(sysInstruction).toContain("Run 20km per week");

    // 2. Execution plan delegated across TASK, GOAL, CALENDAR, and PLANNING
    expect(data.executionPlan.complexity).toBe("MULTI_AGENT");
    const delegatedNames = data.agentExecutions.map((e: AgentExecutionRecordDto) => e.agentName);
    expect(delegatedNames).toEqual(
      expect.arrayContaining(["ORCHESTRATOR", "TASK", "GOAL", "CALENDAR", "PLANNING"]),
    );

    // 3. Proposed schedule staged for approval — ZERO calendar events created yet
    expect(data.pendingApproval).toBeTruthy();
    expect(data.pendingApproval.status).toBe("PENDING");
    expect(data.pendingApproval.actions.length).toBeGreaterThanOrEqual(3);
    expect(h.events.size).toBe(1);

    // Ensure every staged calendar block avoids overlap with existingMeeting
    for (const action of data.pendingApproval.actions as ProposedToolActionDto[]) {
      expect(action.toolName).toBe("createCalendarEvent");
      const s = new Date(String(action.arguments.startAt)).getTime();
      const e = new Date(String(action.arguments.endAt)).getTime();
      const overlaps =
        s < new Date(existingMeeting.endAt).getTime() &&
        e > new Date(existingMeeting.startAt).getTime();
      expect(overlaps).toBe(false);
    }

    // 4. Persisted run inspection endpoint works for User A and blocks User B (IDOR)
    const runDetailA = await request(h.app)
      .get(`/api/v1/ai/runs/${data.runId}`)
      .set("x-test-clerk-user", USER_A.clerkUserId);
    expect(runDetailA.status).toBe(200);
    expect(runDetailA.body.data.run.status).toBe("AWAITING_APPROVAL");
    expect(runDetailA.body.data.agentExecutions.length).toBeGreaterThanOrEqual(5);

    const runDetailB = await request(h.app)
      .get(`/api/v1/ai/runs/${data.runId}`)
      .set("x-test-clerk-user", USER_B.clerkUserId);
    expect(runDetailB.status).toBe(404);

    // 5. User approves plan -> proposed calendar schedule actually executes
    const approveRes = await request(h.app)
      .post(`/api/v1/ai/approvals/${data.pendingApproval.id}/decision`)
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ decision: "APPROVE" });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("EXECUTED");
    expect(h.events.size).toBe(1 + data.pendingApproval.actions.length);
  });

  it("handles partial specialist failures, requests essential clarification cleanly, and supports run cancellation", async () => {
    // Part A: Clarification short-circuits with 0 LLM calls
    const clarifyHarness = createMultiAgentTestHarness();
    const clarifyRes = await request(clarifyHarness.app)
      .post("/api/v1/ai/orchestrate")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Delete everything" });

    expect(clarifyRes.status).toBe(200);
    expect(clarifyHarness.capturedLlmRequests).toHaveLength(0);
    expect(clarifyRes.body.data.clarifyingQuestions.length).toBeGreaterThan(0);
    expect(clarifyRes.body.data.pendingApproval).toBeNull();

    // Part B: Partial specialist failure (KNOWLEDGE throws) -> TASK & CALENDAR still succeed cleanly
    const partialHarness = createMultiAgentTestHarness({ failingNoteRead: true });
    await partialHarness.tasksService.createTask(USER_A, {
      title: "Unfinished task during partial failure test",
      status: "TODO",
      priority: "HIGH",
      tags: [],
      sortOrder: 0,
    });

    const partialRes = await request(partialHarness.app)
      .post("/api/v1/ai/orchestrate")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({
        message: "Review my unfinished tasks and notes to organize my next week",
      });

    expect(partialRes.status).toBe(200);
    expect(partialRes.body.data.partialFailures).toHaveLength(1);
    expect(partialRes.body.data.partialFailures[0]).toMatchObject({
      agentName: "KNOWLEDGE",
      status: "FAILED",
    });
    expect(partialRes.body.data.pendingApproval.actions.length).toBeGreaterThanOrEqual(1);

    // Part C: Cancellation aborts active run and protects against cross-user IDOR cancellation
    let resolveGeminiEntered!: () => void;
    const geminiEnteredPromise = new Promise<void>((resolve) => {
      resolveGeminiEntered = resolve;
    });
    const slowHarness = createMultiAgentTestHarness({
      geminiDelayMs: 500,
      onGeminiInvoked: () => resolveGeminiEntered(),
    });
    const inFlightPromise = request(slowHarness.app)
      .post("/api/v1/ai/orchestrate")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Organize my next week" })
      .then((res) => res);

    await geminiEnteredPromise;
    const activeRunId = [...slowHarness.runs.keys()][0]!;
    expect(activeRunId).toBeTruthy();

    const idorCancel = await request(slowHarness.app)
      .post(`/api/v1/ai/runs/${activeRunId}/cancel`)
      .set("x-test-clerk-user", USER_B.clerkUserId);
    expect(idorCancel.status).toBe(404);

    const cancelRes = await request(slowHarness.app)
      .post(`/api/v1/ai/runs/${activeRunId}/cancel`)
      .set("x-test-clerk-user", USER_A.clerkUserId);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.run.status).toBe("CANCELLED");

    const abortedResponse = await inFlightPromise;
    expect(abortedResponse.status).toBe(503);
  });
});
