import type {
  ApprovalRequestDto,
  ApprovalStatus,
  LifeOsToolName,
  ListApprovalsQuery,
  ListToolCallsQuery,
  ProposedToolActionDto,
  ToolApprovalTier,
  ToolCallRecordDto,
  ToolCallStatus,
} from "@lifeos/shared";
import { Prisma, type PrismaClient } from "@prisma/client";

export interface CreateToolCallRecordInput {
  agentExecutionId: string;
  agentRunId: string;
  userId: string;
  approvalRequestId?: string;
  toolName: string;
  approvalTier: ToolApprovalTier;
  status: ToolCallStatus;
  idempotencyKey?: string;
  sanitizedInput: Record<string, unknown>;
  sanitizedOutput?: Record<string, unknown> | null;
  affectedEntityType?: string | null;
  affectedEntityId?: string | null;
  errorMessage?: string | null;
  durationMs?: number | null;
  executedAt?: Date | null;
}

export interface UpdateToolCallStatusInput {
  toolCallId: string;
  userId: string;
  status: ToolCallStatus;
  sanitizedOutput?: Record<string, unknown> | null;
  affectedEntityType?: string | null;
  affectedEntityId?: string | null;
  errorMessage?: string | null;
  durationMs?: number | null;
  executedAt?: Date | null;
}

export interface CreateApprovalRequestInput {
  userId: string;
  conversationId: string;
  agentRunId: string;
  messageId?: string;
  summary: string;
  actions: ProposedToolActionDto[];
  expiresAt: Date;
}

export interface CreateAuditLogInput {
  userId: string;
  agentRunId?: string;
  actorType: "USER" | "AI_AGENT" | "SYSTEM";
  actorId: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  requestId?: string;
  details?: Record<string, unknown>;
}

export interface ToolExecutionRepositoryPort {
  ensureAgentExecution(params: {
    agentRunId: string;
    userId: string;
    modelName: string;
    taskBrief: string;
  }): Promise<string>;
  completeAgentExecution(params: {
    executionId: string;
    status: "COMPLETED" | "FAILED" | "TIMED_OUT";
    durationMs: number;
    errorMessage?: string;
  }): Promise<void>;
  recordToolCall(input: CreateToolCallRecordInput): Promise<ToolCallRecordDto>;
  updateToolCall(input: UpdateToolCallStatusInput): Promise<ToolCallRecordDto | null>;
  findExecutedIdempotentCall(
    userId: string,
    toolName: string,
    idempotencyKey: string,
  ): Promise<ToolCallRecordDto | null>;
  listToolCalls(
    userId: string,
    query: ListToolCallsQuery,
  ): Promise<{ items: ToolCallRecordDto[]; total: number }>;
  createApprovalRequest(input: CreateApprovalRequestInput): Promise<ApprovalRequestDto>;
  findApprovalRequestById(userId: string, approvalId: string): Promise<ApprovalRequestDto | null>;
  listApprovalRequests(
    userId: string,
    query: ListApprovalsQuery,
  ): Promise<{ items: ApprovalRequestDto[]; total: number }>;
  claimPendingApproval(params: {
    userId: string;
    approvalId: string;
    nextStatus: "APPROVED" | "REJECTED" | "EXPIRED";
    decidedAt: Date;
  }): Promise<ApprovalRequestDto | null>;
  finalizeApprovalRequest(params: {
    userId: string;
    approvalId: string;
    status: ApprovalStatus;
    actions: ProposedToolActionDto[];
    executedAt: Date | null;
    agentRunId: string;
    agentRunStatus: "COMPLETED" | "FAILED" | "CANCELLED";
  }): Promise<ApprovalRequestDto | null>;
  markToolCallsSkippedForApproval(
    userId: string,
    approvalId: string,
    status: ToolCallStatus,
  ): Promise<void>;
  recordAuditLog(input: CreateAuditLogInput): Promise<void>;
}

function toRecordObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function parseActionsJson(value: unknown): ProposedToolActionDto[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    const obj = toRecordObject(item);
    return {
      id: String(obj.id ?? ""),
      toolCallId: String(obj.toolCallId ?? ""),
      toolName: obj.toolName as LifeOsToolName,
      approvalTier: (obj.approvalTier as ToolApprovalTier) ?? "TIER_1_WRITE",
      summary: String(obj.summary ?? ""),
      arguments: toRecordObject(obj.arguments),
      idempotencyKey: typeof obj.idempotencyKey === "string" ? obj.idempotencyKey : null,
      status: (obj.status as ToolCallStatus) ?? "PROPOSED",
      affectedEntityType:
        typeof obj.affectedEntityType === "string" ? obj.affectedEntityType : null,
      affectedEntityId: typeof obj.affectedEntityId === "string" ? obj.affectedEntityId : null,
      errorMessage: typeof obj.errorMessage === "string" ? obj.errorMessage : null,
    };
  });
}

function mapToolCallRow(row: {
  id: string;
  agentRunId: string;
  agentExecutionId: string;
  approvalRequestId: string | null;
  mcpToolName: string;
  approvalTier: ToolApprovalTier;
  status: ToolCallStatus;
  idempotencyKey: string | null;
  sanitizedInputJson: unknown;
  sanitizedOutputJson: unknown;
  affectedEntityType: string | null;
  affectedEntityId: string | null;
  errorMessage: string | null;
  durationMs: number | null;
  executedAt: Date | null;
  createdAt: Date;
}): ToolCallRecordDto {
  return {
    id: row.id,
    agentRunId: row.agentRunId,
    agentExecutionId: row.agentExecutionId,
    approvalRequestId: row.approvalRequestId,
    toolName: row.mcpToolName,
    approvalTier: row.approvalTier,
    status: row.status,
    idempotencyKey: row.idempotencyKey,
    input: toRecordObject(row.sanitizedInputJson),
    output: row.sanitizedOutputJson ? toRecordObject(row.sanitizedOutputJson) : null,
    affectedEntityType: row.affectedEntityType,
    affectedEntityId: row.affectedEntityId,
    errorMessage: row.errorMessage,
    durationMs: row.durationMs,
    executedAt: row.executedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapApprovalRow(row: {
  id: string;
  conversationId: string;
  agentRunId: string;
  status: ApprovalStatus;
  summary: string;
  proposedActionsJson: unknown;
  executionIdempotencyKey: string;
  expiresAt: Date;
  decidedAt: Date | null;
  executedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ApprovalRequestDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    agentRunId: row.agentRunId,
    status: row.status,
    summary: row.summary,
    actions: parseActionsJson(row.proposedActionsJson),
    executionIdempotencyKey: row.executionIdempotencyKey,
    expiresAt: row.expiresAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    executedAt: row.executedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class ToolExecutionRepository implements ToolExecutionRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async ensureAgentExecution(params: {
    agentRunId: string;
    userId: string;
    modelName: string;
    taskBrief: string;
  }): Promise<string> {
    const existing = await this.prisma.agentExecution.findFirst({
      where: {
        agentRunId: params.agentRunId,
        userId: params.userId,
      },
      orderBy: { stepOrder: "asc" },
    });
    if (existing) {
      return existing.id;
    }

    const created = await this.prisma.agentExecution.create({
      data: {
        agentRunId: params.agentRunId,
        userId: params.userId,
        agentName: "ORCHESTRATOR",
        stepOrder: 1,
        taskBrief: params.taskBrief.slice(0, 1000),
        status: "RUNNING",
        modelName: params.modelName,
      },
    });
    return created.id;
  }

  async completeAgentExecution(params: {
    executionId: string;
    status: "COMPLETED" | "FAILED" | "TIMED_OUT";
    durationMs: number;
    errorMessage?: string;
  }): Promise<void> {
    await this.prisma.agentExecution.update({
      where: { id: params.executionId },
      data: {
        status: params.status,
        durationMs: params.durationMs,
        errorMessage: params.errorMessage,
        completedAt: new Date(),
      },
    });
  }

  async recordToolCall(input: CreateToolCallRecordInput): Promise<ToolCallRecordDto> {
    const row = await this.prisma.toolCall.create({
      data: {
        agentExecutionId: input.agentExecutionId,
        agentRunId: input.agentRunId,
        userId: input.userId,
        approvalRequestId: input.approvalRequestId,
        mcpToolName: input.toolName,
        approvalTier: input.approvalTier,
        status: input.status,
        idempotencyKey: input.idempotencyKey,
        sanitizedInputJson: input.sanitizedInput as Prisma.InputJsonValue,
        sanitizedOutputJson:
          input.sanitizedOutput !== undefined && input.sanitizedOutput !== null
            ? (input.sanitizedOutput as Prisma.InputJsonValue)
            : undefined,
        affectedEntityType: input.affectedEntityType ?? undefined,
        affectedEntityId: input.affectedEntityId ?? undefined,
        errorMessage: input.errorMessage ?? undefined,
        durationMs: input.durationMs ?? undefined,
        executedAt: input.executedAt ?? undefined,
      },
    });
    return mapToolCallRow(row);
  }

  async updateToolCall(input: UpdateToolCallStatusInput): Promise<ToolCallRecordDto | null> {
    const updated = await this.prisma.toolCall.updateMany({
      where: {
        id: input.toolCallId,
        userId: input.userId,
      },
      data: {
        status: input.status,
        sanitizedOutputJson:
          input.sanitizedOutput !== undefined && input.sanitizedOutput !== null
            ? (input.sanitizedOutput as Prisma.InputJsonValue)
            : undefined,
        affectedEntityType: input.affectedEntityType ?? undefined,
        affectedEntityId: input.affectedEntityId ?? undefined,
        errorMessage: input.errorMessage ?? undefined,
        durationMs: input.durationMs ?? undefined,
        executedAt: input.executedAt ?? undefined,
      },
    });
    if (updated.count === 0) return null;
    const row = await this.prisma.toolCall.findFirst({
      where: { id: input.toolCallId, userId: input.userId },
    });
    return row ? mapToolCallRow(row) : null;
  }

  async findExecutedIdempotentCall(
    userId: string,
    toolName: string,
    idempotencyKey: string,
  ): Promise<ToolCallRecordDto | null> {
    const row = await this.prisma.toolCall.findFirst({
      where: {
        userId,
        mcpToolName: toolName,
        idempotencyKey,
        status: "EXECUTED",
      },
    });
    return row ? mapToolCallRow(row) : null;
  }

  async listToolCalls(
    userId: string,
    query: ListToolCallsQuery,
  ): Promise<{ items: ToolCallRecordDto[]; total: number }> {
    const where: Prisma.ToolCallWhereInput = {
      userId,
      mcpToolName: query.toolName,
      status: query.status,
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.toolCall.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.toolCall.count({ where }),
    ]);

    return {
      items: rows.map(mapToolCallRow),
      total,
    };
  }

  async createApprovalRequest(input: CreateApprovalRequestInput): Promise<ApprovalRequestDto> {
    const toolCallIds = input.actions.map((a) => a.toolCallId).filter(Boolean);

    const created = await this.prisma.$transaction(async (tx) => {
      const approval = await tx.approvalRequest.create({
        data: {
          userId: input.userId,
          conversationId: input.conversationId,
          agentRunId: input.agentRunId,
          messageId: input.messageId,
          status: "PENDING",
          summary: input.summary,
          proposedActionsJson: input.actions as unknown as Prisma.InputJsonValue,
          expiresAt: input.expiresAt,
        },
      });

      if (toolCallIds.length > 0) {
        await tx.toolCall.updateMany({
          where: {
            id: { in: toolCallIds },
            userId: input.userId,
          },
          data: {
            approvalRequestId: approval.id,
          },
        });
      }

      await tx.agentRun.updateMany({
        where: { id: input.agentRunId, userId: input.userId },
        data: { status: "AWAITING_APPROVAL" },
      });

      return approval;
    });

    return mapApprovalRow(created);
  }

  async findApprovalRequestById(
    userId: string,
    approvalId: string,
  ): Promise<ApprovalRequestDto | null> {
    const row = await this.prisma.approvalRequest.findFirst({
      where: { id: approvalId, userId },
    });
    return row ? mapApprovalRow(row) : null;
  }

  async listApprovalRequests(
    userId: string,
    query: ListApprovalsQuery,
  ): Promise<{ items: ApprovalRequestDto[]; total: number }> {
    const where: Prisma.ApprovalRequestWhereInput = {
      userId,
      status: query.status,
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.approvalRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.approvalRequest.count({ where }),
    ]);

    return {
      items: rows.map(mapApprovalRow),
      total,
    };
  }

  async claimPendingApproval(params: {
    userId: string;
    approvalId: string;
    nextStatus: "APPROVED" | "REJECTED" | "EXPIRED";
    decidedAt: Date;
  }): Promise<ApprovalRequestDto | null> {
    const result = await this.prisma.approvalRequest.updateMany({
      where: {
        id: params.approvalId,
        userId: params.userId,
        status: "PENDING",
      },
      data: {
        status: params.nextStatus,
        decidedAt: params.decidedAt,
      },
    });
    if (result.count === 0) return null;

    const row = await this.prisma.approvalRequest.findFirst({
      where: { id: params.approvalId, userId: params.userId },
    });
    return row ? mapApprovalRow(row) : null;
  }

  async finalizeApprovalRequest(params: {
    userId: string;
    approvalId: string;
    status: ApprovalStatus;
    actions: ProposedToolActionDto[];
    executedAt: Date | null;
    agentRunId: string;
    agentRunStatus: "COMPLETED" | "FAILED" | "CANCELLED";
  }): Promise<ApprovalRequestDto | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.approvalRequest.updateMany({
        where: { id: params.approvalId, userId: params.userId },
        data: {
          status: params.status,
          proposedActionsJson: params.actions as unknown as Prisma.InputJsonValue,
          executedAt: params.executedAt,
        },
      });

      await tx.agentRun.updateMany({
        where: { id: params.agentRunId, userId: params.userId },
        data: {
          status: params.agentRunStatus,
          completedAt: new Date(),
        },
      });

      const updated = await tx.approvalRequest.findFirst({
        where: { id: params.approvalId, userId: params.userId },
      });
      return updated ? mapApprovalRow(updated) : null;
    });
  }

  async markToolCallsSkippedForApproval(
    userId: string,
    approvalId: string,
    status: ToolCallStatus,
  ): Promise<void> {
    await this.prisma.toolCall.updateMany({
      where: {
        approvalRequestId: approvalId,
        userId,
        status: "PROPOSED",
      },
      data: { status },
    });
  }

  async recordAuditLog(input: CreateAuditLogInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        userId: input.userId,
        agentRunId: input.agentRunId,
        actorType: input.actorType,
        actorId: input.actorId,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        requestId: input.requestId,
        detailsJson: input.details ? (input.details as Prisma.InputJsonValue) : undefined,
      },
    });
  }
}
