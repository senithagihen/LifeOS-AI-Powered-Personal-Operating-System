import type {
  AiModelTier,
  AiTokenUsage,
  ApprovalRequestDto,
  LifeOsToolName,
  ToolApprovalTier,
  ToolCallRecordDto,
  ToolDomain,
} from "@lifeos/shared";
import type { z } from "zod";
import type { AiConversationTurn, AiModelFunctionCall } from "../provider.types.js";

export type ToolErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "APPROVAL_REQUIRED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "TIMEOUT"
  | "INTERNAL_ERROR";

export type StructuredToolResult<T = unknown> =
  | {
      ok: true;
      toolName: LifeOsToolName;
      entityType: string;
      entityId?: string;
      status: "EXECUTED" | "PENDING_APPROVAL";
      summary: string;
      data: T;
    }
  | {
      ok: false;
      toolName: string;
      errorCode: ToolErrorCode;
      message: string;
      retryable: boolean;
      details?: unknown;
    };

export interface LifeOsToolDefinition<TSchema extends z.ZodTypeAny = z.ZodTypeAny> {
  readonly name: LifeOsToolName;
  readonly domain: ToolDomain;
  readonly description: string;
  readonly approvalTier: ToolApprovalTier;
  readonly supportsIdempotency: boolean;
  readonly defaultTimeoutMs: number;
  readonly affectedEntityType: string;
  readonly keywords: readonly string[];
  readonly inputSchema: TSchema;
}

export interface ToolExecutionContext {
  userId: string;
  userTimezone: string;
  userRole: "USER" | "PRO_USER" | "ADMIN";
  requestId: string;
  aiRunId: string;
  conversationId: string;
  approvedPlanId?: string;
  allowedDomains?: ToolDomain[];
  maxTimeoutMs?: number;
}

export interface ToolSelectionOptions {
  allowedDomains?: ToolDomain[];
  readOnlyOnly?: boolean;
  maxTools?: number;
}

export interface ModelToolDispatchResult {
  functionResponse: Record<string, unknown>;
  toolCallRecord?: ToolCallRecordDto;
  pendingApprovalProposal?: boolean;
}

export interface ToolTurnDispatcherPort {
  dispatchModelToolCall(
    call: AiModelFunctionCall,
    context: ToolExecutionContext,
    roundIndex: number,
  ): Promise<ModelToolDispatchResult>;
  finalizePendingApprovals?(context: ToolExecutionContext): Promise<ApprovalRequestDto | null>;
}

export interface RunToolLoopInput {
  modelTier: AiModelTier;
  systemInstruction: string;
  history: AiConversationTurn[];
  userMessage: string;
  context: ToolExecutionContext;
  selectionOptions?: ToolSelectionOptions;
  temperature?: number;
  maxOutputTokens?: number;
  maxRounds?: number;
  maxToolCallsPerRound?: number;
  turnDeadlineMs?: number;
  abortSignal?: AbortSignal;
}

export interface RunToolLoopOutput {
  model: string;
  content: string;
  usage: AiTokenUsage;
  latencyMs: number;
  roundsExecuted: number;
  toolExecutions: ToolCallRecordDto[];
  pendingApproval: ApprovalRequestDto | null;
}
