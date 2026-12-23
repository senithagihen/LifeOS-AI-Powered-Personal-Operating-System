import type {
  AgentExecutionRecordDto,
  AgentExecutionStatus,
  AgentRunDetailDto,
  AgentRunStatus,
  ApprovalRequestDto,
  ApprovalStatus,
  LifeOsAgentName,
  LifeOsToolName,
  ProposedToolActionDto,
  ToolApprovalTier,
  ToolCallRecordDto,
  ToolCallStatus,
} from "@lifeos/shared";
import { Prisma, type PrismaClient } from "@prisma/client";

export interface CreateAgentExecutionInput {
  agentRunId: string;
  userId: string;
  agentName: LifeOsAgentName;
  stepOrder: number;
  taskBrief: string;
  modelName: string;
}

export interface FinishAgentExecutionInput {
  executionId: string;
  userId: string;
  status: Exclude<AgentExecutionStatus, "RUNNING">;
  durationMs: number;
  promptTokens?: number;
  completionTokens?: number;
  outputSummary?: Record<string, unknown>;
  errorMessage?: string;
}

export interface AgentOrchestratorRepositoryPort {
  createAgentExecutionStep(input: CreateAgentExecutionInput): Promise<AgentExecutionRecordDto>;
  finishAgentExecutionStep(
    input: FinishAgentExecutionInput,
  ): Promise<AgentExecutionRecordDto | null>;
  getAgentRunDetail(userId: string, runId: string): Promise<AgentRunDetailDto | null>;
  markAgentRunCancelled(
    userId: string,
    runId: string,
    durationMs: number,
  ): Promise<AgentRunDetailDto | null>;
}

function toRecordObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function mapExecutionRow(row: {
  id: string;
  agentRunId: string;
  agentName: LifeOsAgentName;
  stepOrder: number;
  taskBrief: string;
  status: AgentExecutionStatus;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
  durationMs: number | null;
  errorMessage: string | null;
  outputSummaryJson: unknown;
  startedAt: Date;
  completedAt: Date | null;
}): AgentExecutionRecordDto {
  return {
    id: row.id,
    agentRunId: row.agentRunId,
    agentName: row.agentName,
    stepOrder: row.stepOrder,
    taskBrief: row.taskBrief,
    status: row.status,
    modelName: row.modelName,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    durationMs: row.durationMs,
    errorMessage: row.errorMessage,
    outputSummary: toRecordObject(row.outputSummaryJson),
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export class AgentOrchestratorRepository implements AgentOrchestratorRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async createAgentExecutionStep(
    input: CreateAgentExecutionInput,
  ): Promise<AgentExecutionRecordDto> {
    const row = await this.prisma.agentExecution.create({
      data: {
        agentRunId: input.agentRunId,
        userId: input.userId,
        agentName: input.agentName,
        stepOrder: input.stepOrder,
        taskBrief: input.taskBrief.slice(0, 1000),
        status: "RUNNING",
        modelName: input.modelName,
      },
    });
    return mapExecutionRow(row);
  }

  async finishAgentExecutionStep(
    input: FinishAgentExecutionInput,
  ): Promise<AgentExecutionRecordDto | null> {
    const updated = await this.prisma.agentExecution.updateMany({
      where: { id: input.executionId, userId: input.userId },
      data: {
        status: input.status,
        durationMs: input.durationMs,
        promptTokens: input.promptTokens ?? 0,
        completionTokens: input.completionTokens ?? 0,
        outputSummaryJson: input.outputSummary
          ? (input.outputSummary as Prisma.InputJsonValue)
          : undefined,
        errorMessage: input.errorMessage ?? undefined,
        completedAt: new Date(),
      },
    });
    if (updated.count === 0) return null;

    const row = await this.prisma.agentExecution.findFirst({
      where: { id: input.executionId, userId: input.userId },
    });
    return row ? mapExecutionRow(row) : null;
  }

  async getAgentRunDetail(userId: string, runId: string): Promise<AgentRunDetailDto | null> {
    const run = await this.prisma.agentRun.findFirst({
      where: { id: runId, userId },
      include: {
        executions: { orderBy: { stepOrder: "asc" } },
        toolCalls: { orderBy: { createdAt: "asc" } },
        approvalRequests: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!run) return null;

    const approvalRow = run.approvalRequests[0] ?? null;
    const approvalDto: ApprovalRequestDto | null = approvalRow
      ? {
          id: approvalRow.id,
          conversationId: approvalRow.conversationId,
          agentRunId: approvalRow.agentRunId,
          status: approvalRow.status as ApprovalStatus,
          summary: approvalRow.summary,
          actions: Array.isArray(approvalRow.proposedActionsJson)
            ? (approvalRow.proposedActionsJson as unknown as ProposedToolActionDto[])
            : [],
          executionIdempotencyKey: approvalRow.executionIdempotencyKey,
          expiresAt: approvalRow.expiresAt.toISOString(),
          decidedAt: approvalRow.decidedAt?.toISOString() ?? null,
          executedAt: approvalRow.executedAt?.toISOString() ?? null,
          createdAt: approvalRow.createdAt.toISOString(),
          updatedAt: approvalRow.updatedAt.toISOString(),
        }
      : null;

    const toolCalls: ToolCallRecordDto[] = run.toolCalls.map((tc) => ({
      id: tc.id,
      agentRunId: tc.agentRunId,
      agentExecutionId: tc.agentExecutionId,
      approvalRequestId: tc.approvalRequestId,
      toolName: tc.mcpToolName as LifeOsToolName,
      approvalTier: tc.approvalTier as ToolApprovalTier,
      status: tc.status as ToolCallStatus,
      idempotencyKey: tc.idempotencyKey,
      input: toRecordObject(tc.sanitizedInputJson) ?? {},
      output: toRecordObject(tc.sanitizedOutputJson),
      affectedEntityType: tc.affectedEntityType,
      affectedEntityId: tc.affectedEntityId,
      errorMessage: tc.errorMessage,
      durationMs: tc.durationMs,
      executedAt: tc.executedAt?.toISOString() ?? null,
      createdAt: tc.createdAt.toISOString(),
    }));

    return {
      run: {
        id: run.id,
        conversationId: run.conversationId,
        status: run.status as AgentRunStatus,
        intentSummary: run.intentSummary,
        modelName: run.modelName,
        totalPromptTokens: run.totalPromptTokens,
        totalCompletionTokens: run.totalCompletionTokens,
        durationMs: run.durationMs,
        errorCode: run.errorCode,
        errorMessage: run.errorMessage,
        startedAt: run.startedAt.toISOString(),
        completedAt: run.completedAt?.toISOString() ?? null,
      },
      agentExecutions: run.executions.map(mapExecutionRow),
      toolCalls,
      approvalRequest: approvalDto,
    };
  }

  async markAgentRunCancelled(
    userId: string,
    runId: string,
    durationMs: number,
  ): Promise<AgentRunDetailDto | null> {
    const updated = await this.prisma.agentRun.updateMany({
      where: {
        id: runId,
        userId,
        status: { in: ["RUNNING", "AWAITING_APPROVAL"] },
      },
      data: {
        status: "CANCELLED",
        errorCode: "RUN_CANCELLED",
        errorMessage: "Execution cancelled by user",
        durationMs,
        completedAt: new Date(),
      },
    });
    if (updated.count === 0) return null;

    await this.prisma.auditLog.create({
      data: {
        userId,
        agentRunId: runId,
        actorType: "USER",
        actorId: userId,
        action: "ai.agent_run.cancelled",
        resourceType: "AGENT_RUN",
        resourceId: runId,
      },
    });

    return this.getAgentRunDetail(userId, runId);
  }
}
