import { randomUUID } from "node:crypto";
import {
  type AiGenerateWithToolsRequest,
  type AiGenerateWithToolsResponse,
  type AiStreamChunk,
  type AiTextProvider,
} from "@lifeos/ai";
import type {
  AiConversationDto,
  AiMessageDto,
  ApprovalRequestDto,
  ApprovalStatus,
  CalendarEventDto,
  GoalDto,
  HabitDto,
  HabitLogDto,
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
import type { CalendarRepositoryPort } from "../../calendar/calendar.repository.js";
import { CalendarService } from "../../calendar/calendar.service.js";
import type { GoalRepositoryPort } from "../../goals/goals.repository.js";
import { GoalsService } from "../../goals/goals.service.js";
import type { HabitRepositoryPort } from "../../habits/habits.repository.js";
import { HabitsService } from "../../habits/habits.service.js";
import type { NoteRepositoryPort } from "../../notes/notes.repository.js";
import { NotesService } from "../../notes/notes.service.js";
import type { ProjectRepositoryPort } from "../../projects/projects.repository.js";
import { ProjectsService } from "../../projects/projects.service.js";
import type { TaskRepositoryPort } from "../../tasks/tasks.repository.js";
import { TasksService } from "../../tasks/tasks.service.js";
import type { AiRepositoryPort } from "../ai.repository.js";
import type { ContextRetrieverRepositoryPort } from "../context/context-retriever.repository.js";
import type { KnowledgeVectorStorePort } from "../rag/vector-store.port.js";
import type {
  CreateAuditLogInput,
  ToolExecutionRepositoryPort,
} from "../tools/tool-executor.repository.js";
import { ToolExecutorService } from "../tools/tool-executor.service.js";

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_tool_a",
  email: "a@lifeos.dev",
  displayName: "Alex Rivera",
  role: "USER",
  timezone: "America/New_York",
  onboardingCompleted: true,
};

const USER_B: AuthenticatedUserContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  clerkUserId: "clerk_tool_b",
  email: "b@lifeos.dev",
  displayName: "Blake Kim",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

function createInMemoryToolExecutionRepo(
  sharedRuns: Map<string, { status: string; userId?: string }> = new Map(),
) {
  const executions = new Map<string, string>();
  const toolCalls: ToolCallRecordDto[] = [];
  const approvals = new Map<string, ApprovalRequestDto>();
  const auditLogs: CreateAuditLogInput[] = [];
  const agentRuns = sharedRuns;

  const repo: ToolExecutionRepositoryPort & {
    toolCalls: ToolCallRecordDto[];
    approvals: Map<string, ApprovalRequestDto>;
    auditLogs: CreateAuditLogInput[];
    agentRuns: Map<string, { status: string; userId?: string }>;
  } = {
    toolCalls,
    approvals,
    auditLogs,
    agentRuns,
    async ensureAgentExecution({ agentRunId }) {
      const existing = executions.get(agentRunId);
      if (existing) return existing;
      const id = randomUUID();
      executions.set(agentRunId, id);
      if (!agentRuns.has(agentRunId)) {
        agentRuns.set(agentRunId, { status: "RUNNING" });
      }
      return id;
    },
    async completeAgentExecution() {},
    async recordToolCall(input) {
      const rec: ToolCallRecordDto = {
        id: randomUUID(),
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
      (rec as ToolCallRecordDto & { userId?: string }).userId = input.userId;
      toolCalls.push(rec);
      return rec;
    },
    async updateToolCall(input) {
      const found = toolCalls.find(
        (t) => t.id === input.toolCallId && (t as { userId?: string }).userId === input.userId,
      );
      if (!found) return null;
      found.status = input.status;
      if (input.sanitizedOutput !== undefined) found.output = input.sanitizedOutput;
      if (input.affectedEntityType !== undefined)
        found.affectedEntityType = input.affectedEntityType;
      if (input.affectedEntityId !== undefined) found.affectedEntityId = input.affectedEntityId;
      if (input.errorMessage !== undefined) found.errorMessage = input.errorMessage;
      if (input.durationMs !== undefined) found.durationMs = input.durationMs;
      if (input.executedAt !== undefined) {
        found.executedAt = input.executedAt ? input.executedAt.toISOString() : null;
      }
      return found;
    },
    async findExecutedIdempotentCall(userId, toolName, idempotencyKey) {
      return (
        toolCalls.find(
          (t) =>
            (t as { userId?: string }).userId === userId &&
            t.toolName === toolName &&
            t.idempotencyKey === idempotencyKey &&
            t.status === "EXECUTED",
        ) ?? null
      );
    },
    async listToolCalls(userId, query) {
      const filtered = toolCalls.filter(
        (t) =>
          (t as { userId?: string }).userId === userId &&
          (!query.toolName || t.toolName === query.toolName) &&
          (!query.status || t.status === query.status),
      );
      const start = (query.page - 1) * query.limit;
      return { items: filtered.slice(start, start + query.limit), total: filtered.length };
    },
    async createApprovalRequest(input) {
      const now = new Date().toISOString();
      const dto: ApprovalRequestDto = {
        id: randomUUID(),
        conversationId: input.conversationId,
        agentRunId: input.agentRunId,
        status: "PENDING",
        summary: input.summary,
        actions: input.actions,
        executionIdempotencyKey: randomUUID(),
        expiresAt: input.expiresAt.toISOString(),
        decidedAt: null,
        executedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      (dto as ApprovalRequestDto & { userId?: string }).userId = input.userId;
      approvals.set(dto.id, dto);
      for (const action of input.actions) {
        const tc = toolCalls.find((t) => t.id === action.toolCallId);
        if (tc) tc.approvalRequestId = dto.id;
      }
      agentRuns.set(input.agentRunId, { status: "AWAITING_APPROVAL" });
      return dto;
    },
    async findApprovalRequestById(userId, approvalId) {
      const found = approvals.get(approvalId);
      if (!found || (found as { userId?: string }).userId !== userId) return null;
      return found;
    },
    async listApprovalRequests(userId, query) {
      const items = [...approvals.values()].filter(
        (a) =>
          (a as { userId?: string }).userId === userId &&
          (!query.status || a.status === query.status),
      );
      const start = (query.page - 1) * query.limit;
      return { items: items.slice(start, start + query.limit), total: items.length };
    },
    async claimPendingApproval({ userId, approvalId, nextStatus, decidedAt }) {
      const found = approvals.get(approvalId);
      if (
        !found ||
        (found as { userId?: string }).userId !== userId ||
        found.status !== "PENDING"
      ) {
        return null;
      }
      found.status = nextStatus;
      found.decidedAt = decidedAt.toISOString();
      return found;
    },
    async finalizeApprovalRequest(params) {
      const found = approvals.get(params.approvalId);
      if (!found || (found as { userId?: string }).userId !== params.userId) return null;
      found.status = params.status as ApprovalStatus;
      found.actions = params.actions as ProposedToolActionDto[];
      found.executedAt = params.executedAt ? params.executedAt.toISOString() : null;
      found.updatedAt = new Date().toISOString();
      agentRuns.set(params.agentRunId, { status: params.agentRunStatus });
      return found;
    },
    async markToolCallsSkippedForApproval(userId, approvalId, status) {
      for (const tc of toolCalls) {
        if (
          tc.approvalRequestId === approvalId &&
          (tc as { userId?: string }).userId === userId &&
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

  return repo;
}

function createDomainRepos() {
  const tasks = new Map<string, TaskDto>();
  const projects = new Map<string, ProjectDto>();
  const events = new Map<string, CalendarEventDto>();
  const goals = new Map<string, GoalDto>();
  const habits = new Map<string, HabitDto>();
  const habitLogs: HabitLogDto[] = [];
  const notes = new Map<string, NoteDto>();

  const taskRepo: TaskRepositoryPort = {
    async verifyProjectWriteAccess(projectId, userId) {
      const p = projects.get(projectId);
      return Boolean(p && p.userId === userId);
    },
    async findParentForUser(parentTaskId, userId) {
      const t = tasks.get(parentTaskId);
      if (!t || t.userId !== userId) return null;
      return { id: t.id, userId: t.userId, projectId: t.projectId, parentTaskId: t.parentTaskId };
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
      const items = [...tasks.values()].filter((t) => {
        if (t.userId !== userId) return false;
        if (query.search && !t.title.toLowerCase().includes(query.search.toLowerCase()))
          return false;
        if (query.status && t.status !== query.status) return false;
        if (query.priority && t.priority !== query.priority) return false;
        return true;
      });
      return { items: items.slice(0, query.limit), total: items.length };
    },
    async findByIdForUser(taskId, userId) {
      const t = tasks.get(taskId);
      return t && t.userId === userId ? t : null;
    },
    async findExistingForUser(taskId, userId) {
      const t = tasks.get(taskId);
      if (!t || t.userId !== userId) return null;
      return {
        id: t.id,
        userId: t.userId,
        status: t.status,
        completedAt: t.completedAt ? new Date(t.completedAt) : null,
      };
    },
    async update(taskId, userId, input, completedAtUpdate) {
      const existing = tasks.get(taskId)!;
      if (existing.userId !== userId) throw new Error("Ownership violation");
      const updated: TaskDto = {
        ...existing,
        title: input.title ?? existing.title,
        description: input.description !== undefined ? input.description : existing.description,
        status: input.status ?? existing.status,
        priority: input.priority ?? existing.priority,
        dueAt: input.dueAt !== undefined ? input.dueAt : existing.dueAt,
        scheduledDate:
          input.scheduledDate !== undefined ? input.scheduledDate : existing.scheduledDate,
        estimatedMinutes:
          input.estimatedMinutes !== undefined ? input.estimatedMinutes : existing.estimatedMinutes,
        projectId: input.projectId !== undefined ? input.projectId : existing.projectId,
        tags: input.tags ?? existing.tags,
        completedAt:
          completedAtUpdate === undefined
            ? existing.completedAt
            : completedAtUpdate
              ? completedAtUpdate.toISOString()
              : null,
        updatedAt: new Date().toISOString(),
      };
      tasks.set(taskId, updated);
      return updated;
    },
    async bulkUpdateForUser() {
      return { updatedCount: 0 };
    },
    async softDeleteWithSubtasksAndUnlink() {},
  };

  const projectRepo: ProjectRepositoryPort = {
    async verifyGoalOwnership(goalId, userId) {
      const g = goals.get(goalId);
      return Boolean(g && g.userId === userId);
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
        colorHex: input.colorHex ?? null,
        icon: input.icon ?? null,
        archivedAt: null,
        progress: {
          totalTasks: 0,
          completedTasks: 0,
          totalMilestones: 0,
          completedMilestones: 0,
          percentage: 0,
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
      if (links.habitId && habits.get(links.habitId)?.userId !== userId)
        return { missingEntity: "Habit" };
      return {};
    },
    async findOverlappingEvents() {
      return [];
    },
    async listBusyBlocksInRange() {
      return [];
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
    async list(userId, query) {
      const items = [...events.values()].filter((e) => {
        if (e.userId !== userId) return false;
        if (query.eventType && e.eventType !== query.eventType) return false;
        return true;
      });
      return { items: items.slice(0, query.limit), total: items.length };
    },
    async findByIdForUser(eventId, userId) {
      const e = events.get(eventId);
      return e && e.userId === userId ? e : null;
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
        progressPercentage: 0,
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
    async findByIdForUser(goalId, userId) {
      const g = goals.get(goalId);
      return g && g.userId === userId ? g : null;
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
    async create(userId, _today, input) {
      const now = new Date().toISOString();
      const dto: HabitDto = {
        id: randomUUID(),
        userId,
        goalId: input.goalId ?? null,
        title: input.title,
        description: input.description ?? null,
        frequencyType: input.frequencyType ?? "DAILY",
        targetDaysOfWeek: input.targetDaysOfWeek ?? [],
        targetCountPerPeriod: input.targetCountPerPeriod ?? 1,
        unit: input.unit ?? null,
        preferredWindow: input.preferredWindow ?? "ANYTIME",
        isArchived: false,
        stats: {
          currentStreak: 0,
          longestStreak: 0,
          completionRate30d: 0,
          completedToday: false,
          todayCount: 0,
        },
        createdAt: now,
        updatedAt: now,
      };
      habits.set(dto.id, dto);
      return dto;
    },
    async list(userId) {
      const items = [...habits.values()].filter((h) => h.userId === userId);
      return { items, total: items.length };
    },
    async findByIdForUser(id, userId) {
      const h = habits.get(id);
      return h && h.userId === userId ? h : null;
    },
    async findExistingForUser(habitId, userId) {
      const h = habits.get(habitId);
      if (!h || h.userId !== userId) return null;
      return {
        id: h.id,
        userId: h.userId,
        frequencyType: h.frequencyType,
        targetDaysOfWeek: h.targetDaysOfWeek,
        targetCountPerPeriod: h.targetCountPerPeriod,
      };
    },
    async update() {
      throw new Error("Unused");
    },
    async softDelete() {},
    async upsertLog(habitId, _userId, localDate, input, isCompleted) {
      const log: HabitLogDto = {
        id: randomUUID(),
        habitId,
        localDate,
        completedCount: input.completedCount ?? 1,
        isCompleted,
        note: input.note ?? null,
        loggedAt: new Date().toISOString(),
      };
      habitLogs.push(log);
      return log;
    },
    async listLogs() {
      return habitLogs;
    },
  };

  const noteRepo: NoteRepositoryPort = {
    async create(userId, input) {
      const now = new Date().toISOString();
      const dto: NoteDto = {
        id: randomUUID(),
        userId,
        title: input.title,
        contentMarkdown: input.contentMarkdown ?? "",
        folder: input.folder ?? null,
        isPinned: false,
        isArchived: false,
        deletedAt: null,
        tags: [],
        links: [],
        createdAt: now,
        updatedAt: now,
      };
      notes.set(dto.id, dto);
      return dto;
    },
    async list(userId, query) {
      const q = (query.search ?? "").toLowerCase();
      const items = [...notes.values()].filter(
        (n) =>
          n.userId === userId &&
          (!q || n.title.toLowerCase().includes(q) || n.contentMarkdown.toLowerCase().includes(q)),
      );
      return { items: items.slice(0, query.limit), total: items.length };
    },
    async findByIdForUser(id, userId) {
      const n = notes.get(id);
      return n && n.userId === userId ? n : null;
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

  return {
    tasks,
    projects,
    events,
    goals,
    habits,
    habitLogs,
    notes,
    taskRepo,
    projectRepo,
    calendarRepo,
    goalRepo,
    habitRepo,
    noteRepo,
  };
}

function createScriptedAiProvider(
  scriptedRounds: Array<(req: AiGenerateWithToolsRequest) => AiGenerateWithToolsResponse>,
): AiTextProvider {
  let callIndex = 0;
  return {
    providerName: "scripted-tool-gemini",
    resolveModel: (tier) => (tier === "reasoning" ? "gemini-2.5-pro" : "gemini-2.5-flash"),
    async generateText(req) {
      return {
        model: this.resolveModel(req.modelTier),
        content: `Fallback text reply for: ${req.userMessage}`,
        usage: { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
        latencyMs: 5,
      };
    },
    async generateWithTools(req) {
      const responder = scriptedRounds[callIndex];
      callIndex += 1;
      if (!responder) {
        return {
          model: this.resolveModel(req.modelTier),
          content: "No more scripted tool responses.",
          functionCalls: [],
          usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
          latencyMs: 5,
        };
      }
      return responder(req);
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
}

function createMockAiRepo(
  sharedRuns: Map<string, { status: string; userId?: string }> = new Map(),
) {
  const conversations = new Map<string, AiConversationDto>();
  const messages: AiMessageDto[] = [];
  const runs = sharedRuns;

  const aiRepo: AiRepositoryPort & { runs: typeof runs } = {
    runs,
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
      runs.set(id, { status: "RUNNING", userId: input.userId });
      return id;
    },
    async completeAgentRun(input) {
      const existing = runs.get(input.runId);
      if (existing) {
        existing.status = input.status ?? "COMPLETED";
      }
    },
    async failAgentRun(input) {
      const existing = runs.get(input.runId);
      if (existing) existing.status = "FAILED";
    },
    async fetchUserContextSummary() {
      return {
        displayName: "Alex Rivera",
        timezone: "America/New_York",
        workHoursStart: "09:00",
        workHoursEnd: "17:30",
        focusAreas: ["Engineering"],
        localDate: "2026-12-23",
        openTaskCount: 0,
        topTodayTaskTitles: [],
        activeHabitCount: 0,
        activeGoalTitles: [],
      };
    },
  };

  return aiRepo;
}

function buildHarness(aiProvider: AiTextProvider, approvalTtlMs?: number) {
  const domain = createDomainRepos();
  const sharedRuns = new Map<string, { status: string; userId?: string }>();
  const toolRepo = createInMemoryToolExecutionRepo(sharedRuns);
  const aiRepo = createMockAiRepo(sharedRuns);
  const logger = pino({ level: "silent" });

  const tasksService = new TasksService(domain.taskRepo);
  const projectsService = new ProjectsService(domain.projectRepo);
  const calendarService = new CalendarService(domain.calendarRepo);
  const goalsService = new GoalsService(domain.goalRepo);
  const habitsService = new HabitsService(domain.habitRepo);
  const notesService = new NotesService(domain.noteRepo);

  const directExecutor = new ToolExecutorService(
    toolRepo,
    {
      tasksService,
      projectsService,
      calendarService,
      goalsService,
      habitsService,
      notesService,
    },
    logger,
    undefined,
    approvalTtlMs,
  );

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
          displayName: userId === USER_B.userId ? USER_B.displayName : USER_A.displayName,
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
    env: parseEnv({ NODE_ENV: "test", AI_RATE_LIMIT_MAX_REQUESTS: "100" }),
    logger,
    checkDatabase: async () => true,
    userProfileRepository: authRepo,
    taskRepository: domain.taskRepo,
    projectRepository: domain.projectRepo,
    calendarRepository: domain.calendarRepo,
    goalRepository: domain.goalRepo,
    habitRepository: domain.habitRepo,
    noteRepository: domain.noteRepo,
    aiRepository: aiRepo,
    aiProvider,
    contextRetrieverRepository,
    knowledgeVectorStore,
    toolExecutionRepository: toolRepo,
    resolveClerkAuth: (req) => {
      const header = req.header("x-test-clerk-user");
      if (!header) return null;
      return { clerkUserId: header, sessionId: "sess_tool_test" };
    },
  });

  return {
    app,
    domain,
    toolRepo,
    aiRepo,
    directExecutor,
    tasksService,
    projectsService,
    habitsService,
  };
}

describe("Gemini Secure Tool Calling, Approvals, Authorization & Idempotency", () => {
  it("executes authorized TIER_0_READ tools (searchTasks, getTaskDetails, getProjectDetails, getUpcomingEvents, searchNotes) end-to-end", async () => {
    let capturedSecondRoundResponses: unknown;
    const harness = buildHarness(
      createScriptedAiProvider([
        () => ({
          model: "gemini-2.5-flash",
          content: "",
          functionCalls: [
            { id: "c1", name: "searchTasks", args: { view: "all", limit: 5 } },
            { id: "c2", name: "getUpcomingEvents", args: { daysAhead: 3 } },
            { id: "c3", name: "searchNotes", args: { query: "Q1 architecture" } },
          ],
          usage: { promptTokens: 80, completionTokens: 25, totalTokens: 105 },
          latencyMs: 12,
        }),
        (req) => {
          capturedSecondRoundResponses = req.toolTurns?.[1];
          return {
            model: "gemini-2.5-flash",
            content: "Here is your summary: 1 task, 1 calendar block, and 1 matching note.",
            functionCalls: [],
            usage: { promptTokens: 120, completionTokens: 30, totalTokens: 150 },
            latencyMs: 15,
          };
        },
      ]),
    );

    const project = await harness.projectsService.createProject(USER_A, {
      title: "LifeOS Core",
      status: "ACTIVE",
    });
    const task = await harness.tasksService.createTask(USER_A, {
      title: "Finalize Gemini tool schemas",
      status: "TODO",
      priority: "HIGH",
      projectId: project.id,
      tags: ["ai"],
      sortOrder: 0,
    });
    await harness.domain.calendarRepo.create(
      USER_A.userId,
      {
        title: "Deep Architecture Focus",
        startAt: "2026-12-23T14:00:00.000Z",
        endAt: "2026-12-23T15:30:00.000Z",
        isAllDay: false,
        eventType: "FOCUS",
        status: "SCHEDULED",
      },
      [],
    );
    await harness.domain.noteRepo.create(USER_A.userId, {
      title: "Q1 Architecture Spec",
      contentMarkdown: "Keep zero direct Prisma access inside packages/ai.",
      tags: [],
      isPinned: false,
    });

    // Seed another user's private task that MUST NOT be returned
    await harness.tasksService.createTask(USER_B, {
      title: "USER_B_CONFIDENTIAL_TASK",
      status: "TODO",
      priority: "URGENT",
      tags: [],
      sortOrder: 0,
    });

    const chatRes = await request(harness.app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Summarize my tasks, upcoming events, and architecture notes" });

    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.content).toContain("1 task, 1 calendar block, and 1 matching note");
    expect(chatRes.body.data.pendingApproval).toBeNull();
    expect(chatRes.body.data.toolExecutions).toHaveLength(3);
    expect(
      chatRes.body.data.toolExecutions.every((t: ToolCallRecordDto) => t.status === "EXECUTED"),
    ).toBe(true);

    // Ensure User B's task was never leaked to Gemini
    expect(JSON.stringify(capturedSecondRoundResponses)).not.toContain("USER_B_CONFIDENTIAL_TASK");
    expect(JSON.stringify(capturedSecondRoundResponses)).toContain("Finalize Gemini tool schemas");

    // Verify getTaskDetails & getProjectDetails directly as User A succeed and reject User B (IDOR)
    const taskDetailOk = await harness.directExecutor.executeDirectToolCall(
      USER_A,
      "getTaskDetails",
      { taskId: task.id },
    );
    expect(taskDetailOk.ok).toBe(true);

    const projDetailOk = await harness.directExecutor.executeDirectToolCall(
      USER_A,
      "getProjectDetails",
      { projectId: project.id },
    );
    expect(projDetailOk.ok).toBe(true);

    const taskDetailIdor = await harness.directExecutor.executeDirectToolCall(
      USER_B,
      "getTaskDetails",
      { taskId: task.id },
    );
    expect(taskDetailIdor).toMatchObject({ ok: false, errorCode: "NOT_FOUND" });

    // Audit endpoint shows User A's tool history and hides it from User B
    const historyA = await request(harness.app)
      .get("/api/v1/ai/tool-calls")
      .set("x-test-clerk-user", USER_A.clerkUserId);
    expect(historyA.status).toBe(200);
    expect(historyA.body.data).toHaveLength(3);

    const historyB = await request(harness.app)
      .get("/api/v1/ai/tool-calls")
      .set("x-test-clerk-user", USER_B.clerkUserId);
    expect(historyB.status).toBe(200);
    expect(historyB.body.data).toHaveLength(0);
  });

  it("enforces explicit approval policy before executing write tools and handles approve, reject, expiry & idempotency", async () => {
    const existingTaskIdPlaceholder = "33333333-3333-4333-8333-333333333333";
    const harness = buildHarness(
      createScriptedAiProvider([
        (req) => {
          // Use pre-created IDs passed in message or known seeds
          const ids = JSON.parse(req.userMessage.split("IDS:")[1]!) as {
            taskId: string;
            habitId: string;
          };
          return {
            model: "gemini-2.5-pro",
            content: "",
            functionCalls: [
              {
                id: "w1",
                name: "createTask",
                args: {
                  title: "Draft RFC for tool calling",
                  priority: "HIGH",
                  idempotencyKey: "idem-task-create-001",
                },
              },
              {
                id: "w2",
                name: "updateTask",
                args: { taskId: ids.taskId, status: "DONE" },
              },
              {
                id: "w3",
                name: "createProject",
                args: {
                  title: "Agent Safety Initiative",
                  status: "ACTIVE",
                  idempotencyKey: "idem-proj-create-001",
                },
              },
              {
                id: "w4",
                name: "createCalendarEvent",
                args: {
                  title: "RFC Deep Work",
                  startAt: "2026-12-23T16:00:00.000Z",
                  endAt: "2026-12-23T17:00:00.000Z",
                  eventType: "FOCUS",
                  idempotencyKey: "idem-cal-create-001",
                },
              },
              {
                id: "w5",
                name: "createGoal",
                args: {
                  title: "Ship Zero-Trust AI Agents",
                  category: "CAREER",
                  metricType: "NUMERIC",
                  startValue: 0,
                  targetValue: 100,
                  unit: "percent",
                  idempotencyKey: "idem-goal-create-001",
                },
              },
              {
                id: "w6",
                name: "logHabit",
                args: {
                  habitId: ids.habitId,
                  completedCount: 1,
                  idempotencyKey: "idem-habit-log-001",
                },
              },
            ],
            usage: { promptTokens: 200, completionTokens: 90, totalTokens: 290 },
            latencyMs: 25,
          };
        },
        () => ({
          model: "gemini-2.5-pro",
          content: "I staged 6 actions for your approval before making any changes.",
          functionCalls: [],
          usage: { promptTokens: 260, completionTokens: 25, totalTokens: 285 },
          latencyMs: 12,
        }),
      ]),
    );
    void existingTaskIdPlaceholder;

    const existingTask = await harness.tasksService.createTask(USER_A, {
      title: "Existing task to mark done",
      status: "IN_PROGRESS",
      priority: "MEDIUM",
      tags: [],
      sortOrder: 0,
    });
    const habit = await harness.habitsService.createHabit(USER_A, {
      title: "Morning review",
      frequencyType: "DAILY",
      targetDaysOfWeek: [],
      targetCountPerPeriod: 1,
      preferredWindow: "MORNING",
    });

    // Direct write execution without approval must ALWAYS be blocked
    const directBlocked = await harness.directExecutor.executeDirectToolCall(USER_A, "createTask", {
      title: "Bypass attempt",
    });
    expect(directBlocked).toMatchObject({ ok: false, errorCode: "APPROVAL_REQUIRED" });
    expect(
      harness.toolRepo.auditLogs.some((l) => l.action === "ai.tool.unapproved_write_blocked"),
    ).toBe(true);

    // Step 1: Chat stages approval without mutating any DB records yet
    const chatRes = await request(harness.app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({
        modelTier: "reasoning",
        message: `Execute plan IDS:${JSON.stringify({ taskId: existingTask.id, habitId: habit.id })}`,
      });

    expect(chatRes.status).toBe(200);
    expect(chatRes.body.data.pendingApproval).toBeTruthy();
    const approvalId = chatRes.body.data.pendingApproval.id as string;
    const executionIdemKey = chatRes.body.data.pendingApproval.executionIdempotencyKey as string;
    expect(chatRes.body.data.pendingApproval.status).toBe("PENDING");
    expect(chatRes.body.data.pendingApproval.actions).toHaveLength(6);
    expect(harness.aiRepo.runs.get(chatRes.body.data.runId)?.status).toBe("AWAITING_APPROVAL");

    // Verify zero writes happened before explicit approval
    expect(harness.domain.tasks.size).toBe(1);
    expect(harness.domain.projects.size).toBe(0);
    expect(harness.domain.events.size).toBe(0);
    expect(harness.domain.goals.size).toBe(0);
    expect(harness.domain.habitLogs).toHaveLength(0);

    // IDOR check: User B cannot view or approve User A's ApprovalRequest
    const idorGet = await request(harness.app)
      .get(`/api/v1/ai/approvals/${approvalId}`)
      .set("x-test-clerk-user", USER_B.clerkUserId);
    expect(idorGet.status).toBe(404);

    const idorApprove = await request(harness.app)
      .post(`/api/v1/ai/approvals/${approvalId}/decision`)
      .set("x-test-clerk-user", USER_B.clerkUserId)
      .send({ decision: "APPROVE" });
    expect(idorApprove.status).toBe(404);

    // Step 2: User A approves -> all 6 real domain operations execute cleanly
    const approveRes = await request(harness.app)
      .post(`/api/v1/ai/approvals/${approvalId}/decision`)
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ decision: "APPROVE" });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.status).toBe("EXECUTED");
    expect(
      approveRes.body.data.actions.every((a: ProposedToolActionDto) => a.status === "EXECUTED"),
    ).toBe(true);

    expect(harness.domain.tasks.size).toBe(2);
    expect(harness.domain.tasks.get(existingTask.id)?.status).toBe("DONE");
    expect(harness.domain.projects.size).toBe(1);
    expect(harness.domain.events.size).toBe(1);
    expect(harness.domain.goals.size).toBe(1);
    expect(harness.domain.habitLogs).toHaveLength(1);
    expect(harness.aiRepo.runs.get(chatRes.body.data.runId)?.status).toBe("COMPLETED");

    // Step 3: Idempotent replay with executionIdempotencyKey returns cached EXECUTED without duplicates
    const idempotentReplay = await request(harness.app)
      .post(`/api/v1/ai/approvals/${approvalId}/decision`)
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ decision: "APPROVE", idempotencyKey: executionIdemKey });
    expect(idempotentReplay.status).toBe(200);
    expect(idempotentReplay.body.data.status).toBe("EXECUTED");
    expect(harness.domain.tasks.size).toBe(2);

    // Repeating without matching idempotency key conflicts cleanly
    const duplicateRes = await request(harness.app)
      .post(`/api/v1/ai/approvals/${approvalId}/decision`)
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ decision: "APPROVE" });
    expect(duplicateRes.status).toBe(409);

    // Per-tool idempotency check: re-running createTask directly with same key & approvedPlanId does not create a duplicate task
    const replayTool = await harness.directExecutor.executeDirectToolCall(
      USER_A,
      "createTask",
      {
        title: "Draft RFC for tool calling",
        priority: "HIGH",
        idempotencyKey: "idem-task-create-001",
      },
      { approvedPlanId: approvalId },
    );
    expect(replayTool.ok).toBe(true);
    expect(harness.domain.tasks.size).toBe(2);
  });

  it("handles invalid arguments, unauthorized domains, rejection, expiry, and execution timeouts cleanly", async () => {
    const harness = buildHarness(
      createScriptedAiProvider([
        // Round 1: model emits an unknown tool, an invalid arg (injected userId), a forbidden domain call, and a valid write
        () => ({
          model: "gemini-2.5-flash",
          content: "",
          functionCalls: [
            { id: "bad1", name: "dropAllTables", args: {} },
            {
              id: "bad2",
              name: "createTask",
              args: { title: "Injected", userId: USER_B.userId },
            },
            { id: "bad3", name: "searchNotes", args: { query: "secrets" } },
            { id: "ok1", name: "createTask", args: { title: "Valid staged task" } },
          ],
          usage: { promptTokens: 90, completionTokens: 40, totalTokens: 130 },
          latencyMs: 10,
        }),
        (req) => {
          const secondTurnErrors = JSON.stringify(req.toolTurns?.[1] ?? {});
          expect(secondTurnErrors).toContain("is not registered or permitted");
          expect(secondTurnErrors).toContain("VALIDATION_ERROR");
          expect(secondTurnErrors).toContain("FORBIDDEN");
          expect(secondTurnErrors).toContain("PENDING_APPROVAL");
          return {
            model: "gemini-2.5-flash",
            content: "Invalid calls were rejected and valid task staged for approval.",
            functionCalls: [],
            usage: { promptTokens: 110, completionTokens: 20, totalTokens: 130 },
            latencyMs: 10,
          };
        },
      ]),
      // Negative TTL so created approval expires immediately when tested for expiry
      -1000,
    );

    const chatRes = await request(harness.app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({
        message: "Do several actions",
        allowedToolDomains: ["TASKS"],
      });

    expect(chatRes.status).toBe(200);
    const approvalId = chatRes.body.data.pendingApproval.id as string;

    // Invalid arg and forbidden domain were audited cleanly
    expect(harness.toolRepo.toolCalls.some((t) => t.status === "FAILED")).toBe(true);
    expect(harness.toolRepo.toolCalls.some((t) => t.status === "REJECTED")).toBe(true);

    // Simulate approval TTL expiration and verify clean 409 Conflict rejection
    const storedApproval = harness.toolRepo.approvals.get(approvalId);
    if (storedApproval) {
      storedApproval.expiresAt = new Date(Date.now() - 5000).toISOString();
    }
    const expiredRes = await request(harness.app)
      .post(`/api/v1/ai/approvals/${approvalId}/decision`)
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ decision: "APPROVE" });
    expect(expiredRes.status).toBe(409);

    // Rejection path test (with normal TTL)
    const rejectHarness = buildHarness(
      createScriptedAiProvider([
        () => ({
          model: "gemini-2.5-flash",
          content: "",
          functionCalls: [{ id: "r1", name: "createGoal", args: { title: "Rejected goal" } }],
          usage: { promptTokens: 50, completionTokens: 20, totalTokens: 70 },
          latencyMs: 8,
        }),
        () => ({
          model: "gemini-2.5-flash",
          content: "Staged goal creation.",
          functionCalls: [],
          usage: { promptTokens: 60, completionTokens: 15, totalTokens: 75 },
          latencyMs: 8,
        }),
      ]),
    );

    const stageRes = await request(rejectHarness.app)
      .post("/api/v1/ai/chat")
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ message: "Create a goal" });
    const stageId = stageRes.body.data.pendingApproval.id as string;

    const rejectDecision = await request(rejectHarness.app)
      .post(`/api/v1/ai/approvals/${stageId}/decision`)
      .set("x-test-clerk-user", USER_A.clerkUserId)
      .send({ decision: "REJECT", reason: "Not right now" });
    expect(rejectDecision.status).toBe(200);
    expect(rejectDecision.body.data.status).toBe("REJECTED");
    expect(rejectHarness.domain.goals.size).toBe(0);

    // Timeout enforcement test: slow domain call aborts cleanly with TIMEOUT
    const originalList = rejectHarness.domain.taskRepo.list;
    rejectHarness.domain.taskRepo.list = async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return originalList(...args);
    };
    const timeoutOutcome = await rejectHarness.directExecutor.executeDirectToolCall(
      USER_A,
      "searchTasks",
      { view: "all" },
      { maxTimeoutMs: 15 },
    );
    expect(timeoutOutcome).toMatchObject({
      ok: false,
      errorCode: "TIMEOUT",
      retryable: true,
    });
  });
});
