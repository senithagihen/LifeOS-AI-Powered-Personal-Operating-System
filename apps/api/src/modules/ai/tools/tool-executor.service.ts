import { randomUUID } from "node:crypto";
import {
  defaultLifeOsToolRegistry,
  hashActorId,
  sanitizeUserDataFence,
  type LifeOsToolRegistry,
  type ModelToolDispatchResult,
  type StructuredToolResult,
  type ToolErrorCode,
  type ToolExecutionContext,
  type ToolTurnDispatcherPort,
} from "@lifeos/ai";
import type {
  ApprovalDecisionRequest,
  ApprovalRequestDto,
  CreateCalendarEventToolInput,
  CreateGoalToolInput,
  CreateProjectToolInput,
  CreateTaskToolInput,
  GetProjectDetailsToolInput,
  GetTaskDetailsToolInput,
  GetUpcomingEventsToolInput,
  LifeOsToolName,
  ListApprovalsQuery,
  ListToolCallsQuery,
  LogHabitToolInput,
  ProposedToolActionDto,
  SearchNotesToolInput,
  SearchTasksToolInput,
  SpecialistProposedAction,
  ToolCallRecordDto,
  UpdateTaskToolInput,
} from "@lifeos/shared";
import type { Logger } from "pino";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import { AppError, ConflictError, ForbiddenError, NotFoundError } from "../../../utils/errors.js";
import { formatLocalDate } from "../../../utils/timezone.js";
import type { CalendarService } from "../../calendar/calendar.service.js";
import type { GoalsService } from "../../goals/goals.service.js";
import type { HabitsService } from "../../habits/habits.service.js";
import type { NotesService } from "../../notes/notes.service.js";
import type { ProjectsService } from "../../projects/projects.service.js";
import type { TasksService } from "../../tasks/tasks.service.js";
import type { NoteRagService } from "../rag/note-rag.service.js";
import type { ToolExecutionRepositoryPort } from "./tool-executor.repository.js";

const APPROVAL_TTL_MS = 15 * 60 * 1000;
const DEFAULT_TOOL_TIMEOUT_MS = 8000;

export class ToolTimeoutError extends Error {
  constructor(toolName: string, timeoutMs: number) {
    super(`Tool '${toolName}' timed out after ${timeoutMs}ms`);
    this.name = "ToolTimeoutError";
  }
}

async function runWithTimeout<T>(
  operation: () => Promise<T>,
  timeoutMs: number,
  toolName: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new ToolTimeoutError(toolName, timeoutMs));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mapErrorToToolFailure(
  toolName: string,
  error: unknown,
): { errorCode: ToolErrorCode; message: string; retryable: boolean; details?: unknown } {
  if (error instanceof ToolTimeoutError) {
    return {
      errorCode: "TIMEOUT",
      message: error.message,
      retryable: true,
    };
  }
  if (error instanceof AppError) {
    const codeMap: Record<number, ToolErrorCode> = {
      400: "VALIDATION_ERROR",
      401: "UNAUTHORIZED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      409: "CONFLICT",
    };
    return {
      errorCode: codeMap[error.statusCode] ?? "INTERNAL_ERROR",
      message: error.message,
      retryable: error.statusCode >= 500,
      details: error.details,
    };
  }
  return {
    errorCode: "INTERNAL_ERROR",
    message: `Tool '${toolName}' failed unexpectedly`,
    retryable: false,
  };
}

function sanitizeJsonRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val === undefined) continue;
    clean[key] = val;
  }
  return clean;
}

function extractIdempotencyKey(args: Record<string, unknown>): string | undefined {
  return typeof args.idempotencyKey === "string" && args.idempotencyKey.trim().length > 0
    ? args.idempotencyKey.trim()
    : undefined;
}

function summarizeProposedAction(toolName: LifeOsToolName, args: Record<string, unknown>): string {
  switch (toolName) {
    case "createTask":
      return `Create task "${String(args.title ?? "Untitled")}"`;
    case "updateTask":
      return `Update task ${String(args.taskId ?? "")}`;
    case "createProject":
      return `Create project "${String(args.title ?? "Untitled")}"`;
    case "createCalendarEvent":
      return `Schedule calendar event "${String(args.title ?? "Event")}" (${String(args.startAt ?? "")})`;
    case "createGoal":
      return `Create goal "${String(args.title ?? "Goal")}"`;
    case "logHabit":
      return `Log habit check-in for habit ${String(args.habitId ?? "")}`;
    default:
      return `Execute ${toolName}`;
  }
}

export interface ToolDomainServices {
  tasksService: TasksService;
  projectsService: ProjectsService;
  calendarService: CalendarService;
  goalsService: GoalsService;
  habitsService: HabitsService;
  notesService: NotesService;
  noteRagService?: NoteRagService;
}

export class ToolExecutorService {
  private readonly pendingByRun = new Map<
    string,
    { agentExecutionId: string; actions: ProposedToolActionDto[] }
  >();

  constructor(
    private readonly toolRepo: ToolExecutionRepositoryPort,
    private readonly services: ToolDomainServices,
    private readonly logger: Logger,
    private readonly registry: LifeOsToolRegistry = defaultLifeOsToolRegistry,
    private readonly approvalTtlMs: number = APPROVAL_TTL_MS,
  ) {}

  private toActor(context: ToolExecutionContext): AuthenticatedUserContext {
    return {
      userId: context.userId,
      clerkUserId: "verified_ai_context",
      email: "",
      displayName: "User",
      role: context.userRole,
      timezone: context.userTimezone,
      onboardingCompleted: true,
    };
  }

  createTurnDispatcher(modelName: string, userMessage: string): ToolTurnDispatcherPort {
    return {
      dispatchModelToolCall: async (call, context) => {
        const agentExecutionId = await this.toolRepo.ensureAgentExecution({
          agentRunId: context.aiRunId,
          userId: context.userId,
          modelName,
          taskBrief: userMessage,
        });
        return this.handleModelToolCall(call.name, call.args, context, agentExecutionId);
      },
      finalizePendingApprovals: async (context) => {
        return this.flushPendingApprovals(context);
      },
    };
  }

  async listToolCalls(
    actor: AuthenticatedUserContext,
    query: ListToolCallsQuery,
  ): Promise<{ items: ToolCallRecordDto[]; total: number }> {
    return this.toolRepo.listToolCalls(actor.userId, query);
  }

  async listApprovals(
    actor: AuthenticatedUserContext,
    query: ListApprovalsQuery,
  ): Promise<{ items: ApprovalRequestDto[]; total: number }> {
    return this.toolRepo.listApprovalRequests(actor.userId, query);
  }

  async getApprovalById(
    actor: AuthenticatedUserContext,
    approvalId: string,
  ): Promise<ApprovalRequestDto> {
    const approval = await this.toolRepo.findApprovalRequestById(actor.userId, approvalId);
    if (!approval) {
      throw new NotFoundError("Approval request not found");
    }
    return approval;
  }

  /**
   * Handles a tool call requested by Gemini inside the controlled turn loop:
   * - Validates tool registration, domain authorization, and strict Zod arguments.
   * - Executes TIER_0_READ tools immediately through backend domain services.
   * - Stages TIER_1_WRITE / TIER_2_SENSITIVE tools cleanly for explicit user approval.
   */
  async handleModelToolCall(
    toolName: string,
    rawArgs: Record<string, unknown>,
    context: ToolExecutionContext,
    agentExecutionId: string,
  ): Promise<ModelToolDispatchResult> {
    if (!context.userId || context.userId.trim().length === 0) {
      return {
        functionResponse: {
          error: {
            code: "UNAUTHORIZED",
            message: "Authenticated userId is required for all tool operations",
            retryable: false,
          },
        },
      };
    }

    const def = this.registry.getTool(toolName);
    if (!def) {
      await this.toolRepo.recordAuditLog({
        userId: context.userId,
        agentRunId: context.aiRunId,
        actorType: "AI_AGENT",
        actorId: "gemini-tool-orchestrator",
        action: "ai.tool_call.unknown_tool_blocked",
        resourceType: "TOOL_CALL",
        requestId: context.requestId,
        details: { toolName },
      });
      return {
        functionResponse: {
          error: {
            code: "FORBIDDEN",
            message: `Tool '${toolName}' is not registered or permitted`,
            retryable: false,
          },
        },
      };
    }

    if (
      context.allowedDomains &&
      context.allowedDomains.length > 0 &&
      !context.allowedDomains.includes(def.domain)
    ) {
      const rejectedRecord = await this.toolRepo.recordToolCall({
        agentExecutionId,
        agentRunId: context.aiRunId,
        userId: context.userId,
        toolName: def.name,
        approvalTier: def.approvalTier,
        status: "REJECTED",
        sanitizedInput: sanitizeJsonRecord(rawArgs),
        errorMessage: `Domain '${def.domain}' is not authorized for this request`,
      });
      await this.toolRepo.recordAuditLog({
        userId: context.userId,
        agentRunId: context.aiRunId,
        actorType: "AI_AGENT",
        actorId: "gemini-tool-orchestrator",
        action: "ai.tool_call.domain_forbidden",
        resourceType: def.affectedEntityType,
        requestId: context.requestId,
        details: { toolName: def.name, domain: def.domain },
      });
      return {
        toolCallRecord: rejectedRecord,
        functionResponse: {
          error: {
            code: "FORBIDDEN",
            message: `Access to ${def.domain} tools is restricted for this request`,
            retryable: false,
          },
        },
      };
    }

    const validation = this.registry.validateToolArguments(toolName, rawArgs);
    if (!validation.valid) {
      const failedRecord = await this.toolRepo.recordToolCall({
        agentExecutionId,
        agentRunId: context.aiRunId,
        userId: context.userId,
        toolName: def.name,
        approvalTier: def.approvalTier,
        status: "FAILED",
        sanitizedInput: sanitizeJsonRecord(rawArgs),
        errorMessage: validation.message,
      });
      return {
        toolCallRecord: failedRecord,
        functionResponse: {
          error: {
            code: validation.errorCode,
            message: validation.message,
            issues: validation.issues,
            retryable: true,
          },
        },
      };
    }

    const validatedArgs = validation.data as Record<string, unknown>;
    const idempotencyKey = def.supportsIdempotency
      ? extractIdempotencyKey(validatedArgs)
      : undefined;

    // Replay check for idempotent writes
    if (idempotencyKey) {
      const previous = await this.toolRepo.findExecutedIdempotentCall(
        context.userId,
        def.name,
        idempotencyKey,
      );
      if (previous && previous.output) {
        return {
          toolCallRecord: previous,
          functionResponse: {
            output: {
              status: "ALREADY_EXECUTED",
              replayed: true,
              entityType: previous.affectedEntityType,
              entityId: previous.affectedEntityId,
              result: previous.output,
            },
          },
        };
      }
    }

    // Write operations are subject to explicit human approval policy
    if (def.approvalTier !== "TIER_0_READ") {
      if (!context.approvedPlanId) {
        const proposedRecord = await this.toolRepo.recordToolCall({
          agentExecutionId,
          agentRunId: context.aiRunId,
          userId: context.userId,
          toolName: def.name,
          approvalTier: def.approvalTier,
          status: "PROPOSED",
          idempotencyKey,
          sanitizedInput: validatedArgs,
          affectedEntityType: def.affectedEntityType,
        });

        const bucket = this.pendingByRun.get(context.aiRunId) ?? {
          agentExecutionId,
          actions: [],
        };
        bucket.actions.push({
          id: randomUUID(),
          toolCallId: proposedRecord.id,
          toolName: def.name,
          approvalTier: def.approvalTier,
          summary: summarizeProposedAction(def.name, validatedArgs),
          arguments: validatedArgs,
          idempotencyKey: idempotencyKey ?? null,
          status: "PROPOSED",
          affectedEntityType: def.affectedEntityType,
          affectedEntityId: null,
          errorMessage: null,
        });
        this.pendingByRun.set(context.aiRunId, bucket);

        return {
          toolCallRecord: proposedRecord,
          pendingApprovalProposal: true,
          functionResponse: {
            output: {
              status: "PENDING_APPROVAL",
              toolName: def.name,
              approvalTier: def.approvalTier,
              message:
                "State-changing operation has been staged for explicit user approval. Explain the planned action to the user clearly and ask them to approve.",
              proposedSummary: summarizeProposedAction(def.name, validatedArgs),
            },
          },
        };
      }
    }

    // TIER_0_READ (or explicitly approved context) execution via authorized backend domain services
    const result = await this.executeToolWithGuard(
      def.name,
      validatedArgs,
      context,
      idempotencyKey,
    );

    if (result.ok) {
      const executedRecord = await this.toolRepo.recordToolCall({
        agentExecutionId,
        agentRunId: context.aiRunId,
        userId: context.userId,
        approvalRequestId: context.approvedPlanId,
        toolName: def.name,
        approvalTier: def.approvalTier,
        status: "EXECUTED",
        idempotencyKey,
        sanitizedInput: validatedArgs,
        sanitizedOutput: sanitizeJsonRecord(result.data),
        affectedEntityType: result.entityType,
        affectedEntityId: result.entityId ?? null,
        executedAt: new Date(),
      });

      await this.toolRepo.recordAuditLog({
        userId: context.userId,
        agentRunId: context.aiRunId,
        actorType: "AI_AGENT",
        actorId: "gemini-tool-orchestrator",
        action: `ai.tool.${def.name}.executed`,
        resourceType: result.entityType,
        resourceId: result.entityId,
        requestId: context.requestId,
        details: { approvalTier: def.approvalTier },
      });

      return {
        toolCallRecord: executedRecord,
        functionResponse: {
          output: {
            status: "EXECUTED",
            summary: result.summary,
            data: result.data,
          },
        },
      };
    }

    const failedRecord = await this.toolRepo.recordToolCall({
      agentExecutionId,
      agentRunId: context.aiRunId,
      userId: context.userId,
      approvalRequestId: context.approvedPlanId,
      toolName: def.name,
      approvalTier: def.approvalTier,
      status: "FAILED",
      sanitizedInput: validatedArgs,
      errorMessage: result.message,
      executedAt: new Date(),
    });

    return {
      toolCallRecord: failedRecord,
      functionResponse: {
        error: {
          code: result.errorCode,
          message: result.message,
          retryable: result.retryable,
          details: result.details,
        },
      },
    };
  }

  /**
   * Defense-in-depth gate: prevents any caller from directly executing a mutating tool
   * without first passing through ApprovalRequest verification.
   */
  async executeDirectToolCall(
    actor: AuthenticatedUserContext,
    toolName: string,
    rawArgs: unknown,
    contextOverrides: Partial<ToolExecutionContext> = {},
  ): Promise<StructuredToolResult> {
    const def = this.registry.getTool(toolName);
    if (!def) {
      return {
        ok: false,
        toolName,
        errorCode: "NOT_FOUND",
        message: `Tool '${toolName}' does not exist`,
        retryable: false,
      };
    }

    if (def.approvalTier !== "TIER_0_READ" && !contextOverrides.approvedPlanId) {
      await this.toolRepo.recordAuditLog({
        userId: actor.userId,
        agentRunId: contextOverrides.aiRunId,
        actorType: "AI_AGENT",
        actorId: "direct-tool-guard",
        action: "ai.tool.unapproved_write_blocked",
        resourceType: def.affectedEntityType,
        requestId: contextOverrides.requestId,
        details: { toolName: def.name, approvalTier: def.approvalTier },
      });
      return {
        ok: false,
        toolName: def.name,
        errorCode: "APPROVAL_REQUIRED",
        message: `Write tool '${def.name}' requires explicit user approval before execution`,
        retryable: false,
      };
    }

    const validation = this.registry.validateToolArguments(toolName, rawArgs);
    if (!validation.valid) {
      return {
        ok: false,
        toolName: def.name,
        errorCode: "VALIDATION_ERROR",
        message: validation.message,
        retryable: false,
        details: validation.issues,
      };
    }

    const ctx: ToolExecutionContext = {
      userId: actor.userId,
      userTimezone: actor.timezone,
      userRole: actor.role,
      requestId: contextOverrides.requestId ?? randomUUID(),
      aiRunId: contextOverrides.aiRunId ?? randomUUID(),
      conversationId: contextOverrides.conversationId ?? randomUUID(),
      approvedPlanId: contextOverrides.approvedPlanId,
      allowedDomains: contextOverrides.allowedDomains,
      maxTimeoutMs: contextOverrides.maxTimeoutMs,
    };

    const validatedArgs = validation.data as Record<string, unknown>;
    const idempotencyKey = def.supportsIdempotency
      ? extractIdempotencyKey(validatedArgs)
      : undefined;

    return this.executeToolWithGuard(def.name, validatedArgs, ctx, idempotencyKey);
  }

  private async flushPendingApprovals(
    context: ToolExecutionContext,
  ): Promise<ApprovalRequestDto | null> {
    const bucket = this.pendingByRun.get(context.aiRunId);
    this.pendingByRun.delete(context.aiRunId);

    if (!bucket || bucket.actions.length === 0) {
      return null;
    }

    const summary =
      bucket.actions.length === 1
        ? bucket.actions[0]!.summary
        : `Approve ${bucket.actions.length} LifeOS actions (${bucket.actions
            .map((a) => a.toolName)
            .join(", ")})`;

    const approval = await this.toolRepo.createApprovalRequest({
      userId: context.userId,
      conversationId: context.conversationId,
      agentRunId: context.aiRunId,
      summary,
      actions: bucket.actions,
      expiresAt: new Date(Date.now() + this.approvalTtlMs),
    });

    await this.toolRepo.recordAuditLog({
      userId: context.userId,
      agentRunId: context.aiRunId,
      actorType: "AI_AGENT",
      actorId: "gemini-tool-orchestrator",
      action: "ai.approval_request.created",
      resourceType: "APPROVAL_REQUEST",
      resourceId: approval.id,
      requestId: context.requestId,
      details: { actionCount: approval.actions.length },
    });

    return approval;
  }

  /**
   * Stages conflict-resolved state-changing actions produced by the Multi-Agent
   * Orchestrator into persisted PROPOSED ToolCalls + a single PENDING ApprovalRequest.
   */
  async stageProposedActionsForRun(params: {
    actor: AuthenticatedUserContext;
    runId: string;
    agentExecutionId: string;
    conversationId: string;
    requestId: string;
    proposals: readonly SpecialistProposedAction[];
    summaryOverride?: string;
  }): Promise<{ approval: ApprovalRequestDto | null; toolCalls: ToolCallRecordDto[] }> {
    const stagedActions: ProposedToolActionDto[] = [];
    const stagedToolCalls: ToolCallRecordDto[] = [];

    for (const proposal of params.proposals) {
      const def = this.registry.getTool(proposal.toolName);
      if (!def || def.approvalTier === "TIER_0_READ") {
        continue;
      }

      const validation = this.registry.validateToolArguments(proposal.toolName, proposal.arguments);
      if (!validation.valid) {
        const failed = await this.toolRepo.recordToolCall({
          agentExecutionId: params.agentExecutionId,
          agentRunId: params.runId,
          userId: params.actor.userId,
          toolName: def.name,
          approvalTier: def.approvalTier,
          status: "FAILED",
          sanitizedInput: sanitizeJsonRecord(proposal.arguments),
          errorMessage: validation.message,
        });
        stagedToolCalls.push(failed);
        continue;
      }

      const validatedArgs = validation.data as Record<string, unknown>;
      const idempotencyKey = def.supportsIdempotency
        ? (proposal.idempotencyKey ?? extractIdempotencyKey(validatedArgs))
        : undefined;

      const proposedRecord = await this.toolRepo.recordToolCall({
        agentExecutionId: params.agentExecutionId,
        agentRunId: params.runId,
        userId: params.actor.userId,
        toolName: def.name,
        approvalTier: def.approvalTier,
        status: "PROPOSED",
        idempotencyKey,
        sanitizedInput: validatedArgs,
        affectedEntityType: def.affectedEntityType,
      });

      stagedToolCalls.push(proposedRecord);
      stagedActions.push({
        id: randomUUID(),
        toolCallId: proposedRecord.id,
        toolName: def.name,
        approvalTier: def.approvalTier,
        summary: summarizeProposedAction(def.name, validatedArgs),
        arguments: validatedArgs,
        idempotencyKey: idempotencyKey ?? null,
        status: "PROPOSED",
        affectedEntityType: def.affectedEntityType,
        affectedEntityId: null,
        errorMessage: null,
      });
    }

    if (stagedActions.length === 0) {
      return { approval: null, toolCalls: stagedToolCalls };
    }

    const summary =
      params.summaryOverride ??
      (stagedActions.length === 1
        ? stagedActions[0]!.summary
        : `Approve ${stagedActions.length} planned actions (${stagedActions
            .map((a) => a.toolName)
            .join(", ")})`);

    const approval = await this.toolRepo.createApprovalRequest({
      userId: params.actor.userId,
      conversationId: params.conversationId,
      agentRunId: params.runId,
      summary,
      actions: stagedActions,
      expiresAt: new Date(Date.now() + this.approvalTtlMs),
    });

    await this.toolRepo.recordAuditLog({
      userId: params.actor.userId,
      agentRunId: params.runId,
      actorType: "AI_AGENT",
      actorId: "multi-agent-orchestrator",
      action: "ai.approval_request.created",
      resourceType: "APPROVAL_REQUEST",
      resourceId: approval.id,
      requestId: params.requestId,
      details: { actionCount: approval.actions.length },
    });

    return { approval, toolCalls: stagedToolCalls };
  }

  async decideApproval(
    actor: AuthenticatedUserContext,
    approvalId: string,
    input: ApprovalDecisionRequest,
    requestId: string,
  ): Promise<ApprovalRequestDto> {
    const existing = await this.toolRepo.findApprovalRequestById(actor.userId, approvalId);
    if (!existing) {
      throw new NotFoundError("Approval request not found");
    }

    if (
      input.decision === "APPROVE" &&
      existing.status === "EXECUTED" &&
      input.idempotencyKey &&
      input.idempotencyKey === existing.executionIdempotencyKey
    ) {
      return existing;
    }

    if (existing.status !== "PENDING") {
      throw new ConflictError(`Approval request is already ${existing.status}`);
    }

    if (new Date(existing.expiresAt).getTime() <= Date.now()) {
      await this.toolRepo.claimPendingApproval({
        userId: actor.userId,
        approvalId,
        nextStatus: "EXPIRED",
        decidedAt: new Date(),
      });
      await this.toolRepo.markToolCallsSkippedForApproval(actor.userId, approvalId, "SKIPPED");
      throw new ConflictError("Approval request has expired");
    }

    if (input.decision === "REJECT") {
      const rejected = await this.toolRepo.claimPendingApproval({
        userId: actor.userId,
        approvalId,
        nextStatus: "REJECTED",
        decidedAt: new Date(),
      });
      if (!rejected) {
        throw new ConflictError("Approval request was already processed");
      }

      await this.toolRepo.markToolCallsSkippedForApproval(actor.userId, approvalId, "REJECTED");
      const finalized = await this.toolRepo.finalizeApprovalRequest({
        userId: actor.userId,
        approvalId,
        status: "REJECTED",
        actions: rejected.actions.map((a) => ({ ...a, status: "REJECTED" })),
        executedAt: null,
        agentRunId: rejected.agentRunId,
        agentRunStatus: "CANCELLED",
      });

      await this.toolRepo.recordAuditLog({
        userId: actor.userId,
        agentRunId: rejected.agentRunId,
        actorType: "USER",
        actorId: actor.userId,
        action: "ai.approval_request.rejected",
        resourceType: "APPROVAL_REQUEST",
        resourceId: approvalId,
        requestId,
        details: input.reason ? { reason: input.reason } : undefined,
      });

      return finalized ?? rejected;
    }

    // Atomic PENDING -> APPROVED claim prevents concurrent double-execution
    const claimed = await this.toolRepo.claimPendingApproval({
      userId: actor.userId,
      approvalId,
      nextStatus: "APPROVED",
      decidedAt: new Date(),
    });
    if (!claimed) {
      throw new ConflictError("Approval request was already processed");
    }

    const updatedActions: ProposedToolActionDto[] = [];
    let anyFailed = false;

    const executionContext: ToolExecutionContext = {
      userId: actor.userId,
      userTimezone: actor.timezone,
      userRole: actor.role,
      requestId,
      aiRunId: claimed.agentRunId,
      conversationId: claimed.conversationId,
      approvedPlanId: claimed.id,
    };

    for (const action of claimed.actions) {
      const def = this.registry.getTool(action.toolName);
      if (!def) {
        anyFailed = true;
        updatedActions.push({
          ...action,
          status: "FAILED",
          errorMessage: `Tool '${action.toolName}' is no longer registered`,
        });
        continue;
      }

      const idempotencyKey = def.supportsIdempotency
        ? (action.idempotencyKey ?? `${claimed.id}:${action.id}`)
        : undefined;

      // Re-validate stored arguments strictly before execution
      const revalidated = this.registry.validateToolArguments(action.toolName, action.arguments);
      if (!revalidated.valid) {
        anyFailed = true;
        await this.toolRepo.updateToolCall({
          toolCallId: action.toolCallId,
          userId: actor.userId,
          status: "FAILED",
          errorMessage: revalidated.message,
          executedAt: new Date(),
        });
        updatedActions.push({
          ...action,
          status: "FAILED",
          errorMessage: revalidated.message,
        });
        continue;
      }

      const startedMs = Date.now();
      const outcome = await this.executeToolWithGuard(
        def.name,
        revalidated.data as Record<string, unknown>,
        executionContext,
        idempotencyKey,
      );
      const durationMs = Math.max(0, Date.now() - startedMs);

      if (outcome.ok) {
        await this.toolRepo.updateToolCall({
          toolCallId: action.toolCallId,
          userId: actor.userId,
          status: "EXECUTED",
          sanitizedOutput: sanitizeJsonRecord(outcome.data),
          affectedEntityType: outcome.entityType,
          affectedEntityId: outcome.entityId ?? null,
          durationMs,
          executedAt: new Date(),
        });

        await this.toolRepo.recordAuditLog({
          userId: actor.userId,
          agentRunId: claimed.agentRunId,
          actorType: "USER",
          actorId: actor.userId,
          action: `ai.approved_tool.${def.name}.executed`,
          resourceType: outcome.entityType,
          resourceId: outcome.entityId,
          requestId,
          details: { approvalId: claimed.id, idempotencyKey },
        });

        updatedActions.push({
          ...action,
          status: "EXECUTED",
          affectedEntityType: outcome.entityType,
          affectedEntityId: outcome.entityId ?? null,
          errorMessage: null,
        });
      } else {
        anyFailed = true;
        await this.toolRepo.updateToolCall({
          toolCallId: action.toolCallId,
          userId: actor.userId,
          status: "FAILED",
          errorMessage: outcome.message,
          durationMs,
          executedAt: new Date(),
        });

        updatedActions.push({
          ...action,
          status: "FAILED",
          errorMessage: outcome.message,
        });
      }
    }

    const finalApprovalStatus = anyFailed ? "PARTIALLY_FAILED" : "EXECUTED";
    const finalized = await this.toolRepo.finalizeApprovalRequest({
      userId: actor.userId,
      approvalId,
      status: finalApprovalStatus,
      actions: updatedActions,
      executedAt: new Date(),
      agentRunId: claimed.agentRunId,
      agentRunStatus: anyFailed ? "FAILED" : "COMPLETED",
    });

    this.logger.info(
      {
        event: "ai.approval.executed",
        requestId,
        aiRunId: claimed.agentRunId,
        actorHash: hashActorId(actor.userId),
        approvalId,
        status: finalApprovalStatus,
        actionCount: updatedActions.length,
      },
      "Processed AI approval decision",
    );

    return finalized ?? claimed;
  }

  private async executeToolWithGuard(
    toolName: LifeOsToolName,
    validatedArgs: Record<string, unknown>,
    context: ToolExecutionContext,
    idempotencyKey?: string,
  ): Promise<StructuredToolResult> {
    const def = this.registry.getTool(toolName);
    if (!def) {
      return {
        ok: false,
        toolName,
        errorCode: "NOT_FOUND",
        message: `Unknown tool '${toolName}'`,
        retryable: false,
      };
    }

    if (idempotencyKey && def.supportsIdempotency) {
      const prior = await this.toolRepo.findExecutedIdempotentCall(
        context.userId,
        def.name,
        idempotencyKey,
      );
      if (prior && prior.output) {
        return {
          ok: true,
          toolName: def.name,
          entityType: prior.affectedEntityType ?? def.affectedEntityType,
          entityId: prior.affectedEntityId ?? undefined,
          status: "EXECUTED",
          summary: `Idempotent replay for ${def.name}`,
          data: prior.output,
        };
      }
    }

    if (def.approvalTier !== "TIER_0_READ" && !context.approvedPlanId) {
      throw new ForbiddenError("Write tool execution blocked without an approved plan");
    }

    const timeoutMs = Math.min(
      def.defaultTimeoutMs,
      context.maxTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS,
    );
    const actor = this.toActor(context);

    try {
      return await runWithTimeout(
        () => this.dispatchToDomainService(def.name, actor, validatedArgs),
        timeoutMs,
        def.name,
      );
    } catch (error) {
      const mapped = mapErrorToToolFailure(def.name, error);
      return {
        ok: false,
        toolName: def.name,
        errorCode: mapped.errorCode,
        message: mapped.message,
        retryable: mapped.retryable,
        details: mapped.details,
      };
    }
  }

  private async dispatchToDomainService(
    toolName: LifeOsToolName,
    actor: AuthenticatedUserContext,
    args: Record<string, unknown>,
  ): Promise<StructuredToolResult> {
    switch (toolName) {
      case "createTask": {
        const input = args as CreateTaskToolInput;
        const created = await this.services.tasksService.createTask(actor, {
          title: input.title,
          description: input.description,
          status: "TODO",
          priority: input.priority ?? "MEDIUM",
          dueAt: input.dueAt,
          scheduledDate: input.scheduledDate,
          estimatedMinutes: input.estimatedMinutes,
          projectId: input.projectId,
          parentTaskId: input.parentTaskId,
          tags: input.tags ?? [],
          sortOrder: 0,
        });
        return {
          ok: true,
          toolName,
          entityType: "TASK",
          entityId: created.id,
          status: "EXECUTED",
          summary: `Created task "${created.title}" (${created.priority})`,
          data: { task: created },
        };
      }

      case "updateTask": {
        const { taskId, ...updates } = args as UpdateTaskToolInput;
        const updated = await this.services.tasksService.updateTask(actor, taskId, updates);
        return {
          ok: true,
          toolName,
          entityType: "TASK",
          entityId: updated.id,
          status: "EXECUTED",
          summary: `Updated task "${updated.title}" (status: ${updated.status})`,
          data: { task: updated },
        };
      }

      case "searchTasks": {
        const input = args as SearchTasksToolInput;
        const result = await this.services.tasksService.listTasks(actor, {
          page: 1,
          limit: input.limit ?? 10,
          view: input.view ?? "all",
          status: input.status,
          priority: input.priority,
          projectId: input.projectId,
          tag: input.tag,
          overdue: input.overdue,
          search: input.query,
          includeSubtasks: true,
          sortBy: "dueAt",
          sortOrder: "asc",
        });
        return {
          ok: true,
          toolName,
          entityType: "TASK",
          status: "EXECUTED",
          summary: `Found ${result.items.length} of ${result.total} matching task(s)`,
          data: {
            total: result.total,
            tasks: result.items.map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              priority: t.priority,
              dueAt: t.dueAt,
              scheduledDate: t.scheduledDate,
              projectId: t.projectId,
              tags: t.tags,
            })),
          },
        };
      }

      case "getTaskDetails": {
        const input = args as GetTaskDetailsToolInput;
        const task = await this.services.tasksService.getTaskById(actor, input.taskId);
        return {
          ok: true,
          toolName,
          entityType: "TASK",
          entityId: task.id,
          status: "EXECUTED",
          summary: `Fetched details for task "${task.title}"`,
          data: { task },
        };
      }

      case "createProject": {
        const input = args as CreateProjectToolInput;
        const created = await this.services.projectsService.createProject(actor, {
          title: input.title,
          description: input.description,
          goalId: input.goalId,
          status: input.status ?? "PLANNING",
          targetStartDate: input.targetStartDate,
          targetEndDate: input.targetEndDate,
          colorHex: input.colorHex,
          icon: input.icon,
        });
        return {
          ok: true,
          toolName,
          entityType: "PROJECT",
          entityId: created.id,
          status: "EXECUTED",
          summary: `Created project "${created.title}" (${created.status})`,
          data: { project: created },
        };
      }

      case "getProjectDetails": {
        const input = args as GetProjectDetailsToolInput;
        const project = await this.services.projectsService.getProjectById(actor, input.projectId);
        return {
          ok: true,
          toolName,
          entityType: "PROJECT",
          entityId: project.id,
          status: "EXECUTED",
          summary: `Fetched project "${project.title}" (${project.progress.percentage}% complete)`,
          data: { project },
        };
      }

      case "createCalendarEvent": {
        const input = args as CreateCalendarEventToolInput;
        const created = await this.services.calendarService.createEvent(actor, {
          title: input.title,
          description: input.description,
          startAt: input.startAt,
          endAt: input.endAt,
          isAllDay: input.isAllDay ?? false,
          eventType: input.eventType ?? "FOCUS",
          status: "SCHEDULED",
          location: input.location,
          taskId: input.taskId,
          projectId: input.projectId,
          habitId: input.habitId,
        });
        return {
          ok: true,
          toolName,
          entityType: "CALENDAR_EVENT",
          entityId: created.id,
          status: "EXECUTED",
          summary: `Scheduled "${created.title}" from ${created.startAt} to ${created.endAt}`,
          data: { event: created },
        };
      }

      case "getUpcomingEvents": {
        const input = args as GetUpcomingEventsToolInput;
        const startDate = input.startAt ? new Date(input.startAt) : new Date();
        const endDate = input.endAt
          ? new Date(input.endAt)
          : new Date(startDate.getTime() + (input.daysAhead ?? 7) * 24 * 60 * 60 * 1000);
        const result = await this.services.calendarService.listEvents(actor, {
          page: 1,
          limit: input.limit ?? 15,
          startAt: startDate.toISOString(),
          endAt: endDate.toISOString(),
          eventType: input.eventType,
          sortOrder: "asc",
        });
        return {
          ok: true,
          toolName,
          entityType: "CALENDAR_EVENT",
          status: "EXECUTED",
          summary: `Found ${result.items.length} upcoming calendar event(s)`,
          data: {
            total: result.total,
            events: result.items.map((e) => ({
              id: e.id,
              title: e.title,
              startAt: e.startAt,
              endAt: e.endAt,
              eventType: e.eventType,
              status: e.status,
              location: e.location,
            })),
          },
        };
      }

      case "createGoal": {
        const input = args as CreateGoalToolInput;
        const created = await this.services.goalsService.createGoal(actor, {
          title: input.title,
          motivation: input.motivation,
          category: input.category ?? "PERSONAL",
          timeframe: input.timeframe ?? "QUARTERLY",
          targetDate: input.targetDate,
          metricType: input.metricType ?? "PROJECT_ROLLUP",
          startValue: input.startValue,
          targetValue: input.targetValue,
          currentValue: input.currentValue,
          unit: input.unit,
          confidence: input.confidence ?? "ON_TRACK",
        });
        return {
          ok: true,
          toolName,
          entityType: "GOAL",
          entityId: created.id,
          status: "EXECUTED",
          summary: `Created goal "${created.title}" (${created.category})`,
          data: { goal: created },
        };
      }

      case "logHabit": {
        const input = args as LogHabitToolInput;
        const targetLocalDate =
          input.localDate ?? formatLocalDate(new Date(), actor.timezone || "UTC");
        const logged = await this.services.habitsService.logHabitCheckIn(
          actor,
          input.habitId,
          targetLocalDate,
          {
            completedCount: input.completedCount ?? 1,
            isCompleted: input.isCompleted,
            note: input.note,
          },
        );
        return {
          ok: true,
          toolName,
          entityType: "HABIT_LOG",
          entityId: logged.id,
          status: "EXECUTED",
          summary: `Logged habit check-in on ${logged.localDate} (completed: ${logged.isCompleted})`,
          data: { habitLog: logged },
        };
      }

      case "searchNotes": {
        const input = args as SearchNotesToolInput;
        if (this.services.noteRagService) {
          const chunks = await this.services.noteRagService.retrieveRelevantChunks(
            actor.userId,
            input.query,
            {
              topK: input.limit ?? 5,
              folder: input.folder,
              tagSlugs: input.tags,
              includeArchived: input.includeArchived ?? false,
            },
          );
          if (chunks.length > 0) {
            return {
              ok: true,
              toolName,
              entityType: "NOTE",
              status: "EXECUTED",
              summary: `Retrieved ${chunks.length} relevant note excerpt(s) via RAG search`,
              data: {
                matches: chunks.map((c) => ({
                  noteId: c.noteId,
                  title: c.title,
                  headingPath: c.headingPath,
                  excerpt: sanitizeUserDataFence(c.content).slice(0, 600),
                  score: Number(c.score.toFixed(4)),
                })),
              },
            };
          }
        }

        const listed = await this.services.notesService.listNotes(actor, {
          page: 1,
          limit: input.limit ?? 5,
          search: input.query,
          folder: input.folder,
          tag: input.tags?.[0],
          isArchived: input.includeArchived ?? false,
          includeDeleted: false,
          sortBy: "updatedAt",
          sortOrder: "desc",
        });

        return {
          ok: true,
          toolName,
          entityType: "NOTE",
          status: "EXECUTED",
          summary: `Found ${listed.items.length} matching note(s)`,
          data: {
            matches: listed.items.map((n) => ({
              noteId: n.id,
              title: n.title,
              folder: n.folder,
              excerpt: sanitizeUserDataFence(n.contentMarkdown).slice(0, 600),
              tags: n.tags.map((t) => t.slug),
            })),
          },
        };
      }
    }
  }
}
