import type { UserContextSummary } from "@lifeos/ai";
import type { AiConversationDto, AiMessageDto, AiMessageRole } from "@lifeos/shared";
import { Prisma, type PrismaClient } from "@prisma/client";

export interface CreateAgentRunInput {
  userId: string;
  conversationId: string;
  triggerMessageId: string;
  requestId: string;
  modelName: string;
  intentSummary?: string;
}

export interface CompleteAgentRunInput {
  runId: string;
  responseMessageId: string;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  durationMs: number;
  status?: "COMPLETED" | "AWAITING_APPROVAL";
}

export interface FailAgentRunInput {
  runId: string;
  errorCode: string;
  errorMessage: string;
  durationMs: number;
}

export interface AiRepositoryPort {
  createConversation(userId: string, title: string): Promise<AiConversationDto>;
  findConversationById(userId: string, conversationId: string): Promise<AiConversationDto | null>;
  updateConversationSummary(userId: string, conversationId: string, summary: string): Promise<void>;
  listConversations(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: AiConversationDto[]; total: number }>;
  listRecentMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<AiMessageDto[]>;
  createMessage(params: {
    conversationId: string;
    userId: string;
    role: AiMessageRole;
    content: string;
    metadataJson?: Record<string, unknown>;
  }): Promise<AiMessageDto>;
  createAgentRun(input: CreateAgentRunInput): Promise<string>;
  completeAgentRun(input: CompleteAgentRunInput): Promise<void>;
  failAgentRun(input: FailAgentRunInput): Promise<void>;
  fetchUserContextSummary(userId: string, timezone: string): Promise<UserContextSummary>;
}

function toLocalDateString(timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export class AiRepository implements AiRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async createConversation(userId: string, title: string): Promise<AiConversationDto> {
    const row = await this.prisma.conversation.create({
      data: {
        userId,
        title: title.slice(0, 200),
      },
    });
    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      summary: row.summary,
      isArchived: row.isArchived,
      lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async findConversationById(
    userId: string,
    conversationId: string,
  ): Promise<AiConversationDto | null> {
    const row = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        userId,
        deletedAt: null,
      },
    });
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      summary: row.summary,
      isArchived: row.isArchived,
      lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async updateConversationSummary(
    userId: string,
    conversationId: string,
    summary: string,
  ): Promise<void> {
    await this.prisma.conversation.updateMany({
      where: { id: conversationId, userId, deletedAt: null },
      data: {
        summary,
        summaryUpdatedAt: new Date(),
      },
    });
  }

  async listConversations(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: AiConversationDto[]; total: number }> {
    const where = { userId, deletedAt: null };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.conversation.findMany({
        where,
        orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.conversation.count({ where }),
    ]);

    return {
      items: rows.map((row) => ({
        id: row.id,
        userId: row.userId,
        title: row.title,
        summary: row.summary,
        isArchived: row.isArchived,
        lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      total,
    };
  }

  async listRecentMessages(
    userId: string,
    conversationId: string,
    limit: number,
  ): Promise<AiMessageDto[]> {
    const rows = await this.prisma.message.findMany({
      where: {
        conversationId,
        userId,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return rows.reverse().map((row) => ({
      id: row.id,
      conversationId: row.conversationId,
      role: row.role,
      content: row.content,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async createMessage(params: {
    conversationId: string;
    userId: string;
    role: AiMessageRole;
    content: string;
    metadataJson?: Record<string, unknown>;
  }): Promise<AiMessageDto> {
    const now = new Date();
    const [msg] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          conversationId: params.conversationId,
          userId: params.userId,
          role: params.role,
          content: params.content,
          metadataJson: params.metadataJson
            ? (params.metadataJson as Prisma.InputJsonValue)
            : undefined,
        },
      }),
      this.prisma.conversation.update({
        where: { id: params.conversationId },
        data: { lastMessageAt: now },
      }),
    ]);

    return {
      id: msg.id,
      conversationId: msg.conversationId,
      role: msg.role,
      content: msg.content,
      createdAt: msg.createdAt.toISOString(),
    };
  }

  async createAgentRun(input: CreateAgentRunInput): Promise<string> {
    const run = await this.prisma.agentRun.create({
      data: {
        userId: input.userId,
        conversationId: input.conversationId,
        triggerMessageId: input.triggerMessageId,
        requestId: input.requestId,
        status: "RUNNING",
        modelName: input.modelName,
        intentSummary: input.intentSummary,
      },
    });
    return run.id;
  }

  async completeAgentRun(input: CompleteAgentRunInput): Promise<void> {
    const nextStatus = input.status ?? "COMPLETED";
    await this.prisma.agentRun.update({
      where: { id: input.runId },
      data: {
        status: nextStatus,
        responseMessageId: input.responseMessageId,
        modelName: input.modelName,
        totalPromptTokens: input.promptTokens,
        totalCompletionTokens: input.completionTokens,
        durationMs: input.durationMs,
        completedAt: nextStatus === "COMPLETED" ? new Date() : null,
      },
    });
  }

  async failAgentRun(input: FailAgentRunInput): Promise<void> {
    await this.prisma.agentRun.update({
      where: { id: input.runId },
      data: {
        status: "FAILED",
        errorCode: input.errorCode,
        errorMessage: input.errorMessage,
        durationMs: input.durationMs,
        completedAt: new Date(),
      },
    });
  }

  async fetchUserContextSummary(userId: string, timezone: string): Promise<UserContextSummary> {
    const [profile, openTaskCount, topTasks, activeHabitCount, topGoals] = await Promise.all([
      this.prisma.userProfile.findFirst({
        where: { id: userId, deletedAt: null },
        select: {
          displayName: true,
          timezone: true,
          workHoursStart: true,
          workHoursEnd: true,
          focusAreas: true,
        },
      }),
      this.prisma.task.count({
        where: {
          userId,
          deletedAt: null,
          status: { in: ["TODO", "IN_PROGRESS"] },
        },
      }),
      this.prisma.task.findMany({
        where: {
          userId,
          deletedAt: null,
          status: { in: ["TODO", "IN_PROGRESS"] },
        },
        orderBy: [{ priority: "desc" }, { dueAt: "asc" }, { createdAt: "desc" }],
        take: 5,
        select: { title: true },
      }),
      this.prisma.habit.count({
        where: { userId, deletedAt: null, isArchived: false },
      }),
      this.prisma.goal.findMany({
        where: { userId, deletedAt: null, status: "ACTIVE" },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: { title: true },
      }),
    ]);

    const resolvedTz = profile?.timezone ?? timezone;
    return {
      displayName: profile?.displayName ?? "User",
      timezone: resolvedTz,
      workHoursStart: profile?.workHoursStart ?? "09:00",
      workHoursEnd: profile?.workHoursEnd ?? "17:30",
      focusAreas: profile?.focusAreas ?? [],
      localDate: toLocalDateString(resolvedTz),
      openTaskCount,
      topTodayTaskTitles: topTasks.map((t) => t.title),
      activeHabitCount,
      activeGoalTitles: topGoals.map((g) => g.title),
    };
  }
}
