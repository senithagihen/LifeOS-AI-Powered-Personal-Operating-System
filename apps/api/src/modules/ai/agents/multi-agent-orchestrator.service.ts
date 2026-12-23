import {
  AiExecutionTracer,
  buildLifeOsPolicyHeader,
  buildSystemInstructionFromContextXml,
  createDeterministicExecutionPlan,
  estimateModelCostUsd,
  hashActorId,
  resolveActionPlanConflicts,
  sanitizeUserDataFence,
  type AiTextProvider,
  type CalendarSlotWindow,
  type ExistingCalendarSpan,
} from "@lifeos/ai";
import type {
  AgentExecutionRecordDto,
  AiChatRequest,
  AiChatResponseDto,
  AiContextTelemetry,
  ApprovalRequestDto,
  ExecutionPlanDto,
  PartialAgentFailureDto,
  SpecialistOutput,
  SpecialistProposedAction,
  ToolCallRecordDto,
} from "@lifeos/shared";
import type { Logger } from "pino";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import { NotFoundError, ServiceUnavailableError } from "../../../utils/errors.js";
import { formatLocalDate } from "../../../utils/timezone.js";
import type { AiRepositoryPort } from "../ai.repository.js";
import type { ContextRetrieverService } from "../context/context-retriever.service.js";
import { AiRunTraceStore, createPinoTraceSink } from "../observability/trace-store.js";
import type { ToolExecutorService } from "../tools/tool-executor.service.js";
import type { AgentOrchestratorRepositoryPort } from "./agent-orchestrator.repository.js";
import type { SpecialistAgentsRunner } from "./specialist-agents.runner.js";

const DEFAULT_ORCHESTRATOR_DEADLINE_MS = 28_000;

export interface OrchestratorContextBundle {
  actor: AuthenticatedUserContext;
  request: AiChatRequest;
  requestId: string;
  conversationId: string;
  userMessageId: string;
  runId: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  systemInstruction: string;
  contextTelemetry?: AiContextTelemetry;
  startedAt: number;
  tracer?: AiExecutionTracer;
  abortSignal?: AbortSignal;
}

export class MultiAgentOrchestratorService {
  private readonly activeRunAbortControllers = new Map<string, AbortController>();

  constructor(
    private readonly aiRepo: AiRepositoryPort,
    private readonly orchRepo: AgentOrchestratorRepositoryPort,
    private readonly specialistRunner: SpecialistAgentsRunner,
    private readonly toolExecutor: ToolExecutorService,
    private readonly aiProvider: AiTextProvider,
    private readonly logger: Logger,
    private readonly contextRetriever?: ContextRetrieverService,
    private readonly traceStore: AiRunTraceStore = new AiRunTraceStore(),
  ) {}

  /**
   * Cancels an active run belonging to the authenticated user.
   */
  async cancelRun(actor: AuthenticatedUserContext, runId: string) {
    const controller = this.activeRunAbortControllers.get(runId);
    if (controller) {
      controller.abort();
    }
    const existing = await this.orchRepo.getAgentRunDetail(actor.userId, runId);
    if (!existing) {
      return null;
    }
    if (existing.run.status === "RUNNING" || existing.run.status === "AWAITING_APPROVAL") {
      const durationMs = Math.max(0, Date.now() - new Date(existing.run.startedAt).getTime());
      return this.orchRepo.markAgentRunCancelled(actor.userId, runId, durationMs);
    }
    return existing;
  }

  async getRunDetail(actor: AuthenticatedUserContext, runId: string) {
    return this.orchRepo.getAgentRunDetail(actor.userId, runId);
  }

  /**
   * Executes the 10-step LifeOS Multi-Agent Workflow:
   * 1. Receive request & register cancellation signal
   * 2. Build relevant personal & RAG context
   * 3. Determine task complexity
   * 4. Create bounded deterministic execution plan
   * 5. Delegate parallel data-gathering specialists & planning synthesis
   * 6. Collect & validate typed specialist outputs (handling partial failures)
   * 7. Resolve conflicts deterministically across proposals & calendar events
   * 8. Stage state-changing actions for explicit Human Approval
   * 9. Synthesize final grounded response in a single bounded Gemini call
   * 10. Persist full execution history & return verified result
   */
  async orchestrateTurn(bundle: OrchestratorContextBundle): Promise<AiChatResponseDto> {
    const {
      actor,
      request: input,
      requestId,
      conversationId,
      userMessageId,
      runId,
      history,
      systemInstruction,
      contextTelemetry,
      startedAt,
    } = bundle;

    const runController = new AbortController();
    this.activeRunAbortControllers.set(runId, runController);

    const forwardExternalAbort = () => runController.abort();
    bundle.abortSignal?.addEventListener("abort", forwardExternalAbort, { once: true });

    const deadlineTimer = setTimeout(() => {
      runController.abort();
    }, DEFAULT_ORCHESTRATOR_DEADLINE_MS);

    const targetModel = this.aiProvider.resolveModel(input.modelTier);
    const tracer =
      bundle.tracer ??
      new AiExecutionTracer({
        userId: actor.userId,
        traceId: requestId,
        runId,
        sinks: [createPinoTraceSink(this.logger)],
      });
    const rootSpan = tracer.startSpan({
      kind: "AI_REQUEST",
      name: "ai.orchestrate",
      model: targetModel,
      attributes: {
        orchestrationMode: input.orchestrationMode,
        modelTier: input.modelTier,
      },
    });
    const orchExecution = await this.orchRepo.createAgentExecutionStep({
      agentRunId: runId,
      userId: actor.userId,
      agentName: "ORCHESTRATOR",
      stepOrder: 0,
      taskBrief: input.message.slice(0, 500),
      modelName: targetModel,
    });

    try {
      const executionPlan = createDeterministicExecutionPlan(input.message, {
        forceMultiAgent: input.orchestrationMode === "multi_agent",
        maxSpecialistSteps: 4,
      });

      // Step 3/4 early exit: request essential clarification without modifying state
      if (executionPlan.requiresClarification) {
        const clarificationContent = [
          "Before I modify or remove anything, could you clarify:",
          ...executionPlan.clarifyingQuestions.map((q, idx) => `${idx + 1}. ${q}`),
        ].join("\n");

        const assistantMessage = await this.aiRepo.createMessage({
          conversationId,
          userId: actor.userId,
          role: "ASSISTANT",
          content: clarificationContent,
          metadataJson: { runId, requiresClarification: true },
        });

        const durationMs = Math.max(0, Date.now() - startedAt);
        const finalizedOrch = await this.orchRepo.finishAgentExecutionStep({
          executionId: orchExecution.id,
          userId: actor.userId,
          status: "COMPLETED",
          durationMs,
          outputSummary: { clarifyingQuestions: executionPlan.clarifyingQuestions },
        });

        await this.aiRepo.completeAgentRun({
          runId,
          responseMessageId: assistantMessage.id,
          modelName: targetModel,
          promptTokens: 0,
          completionTokens: 0,
          durationMs,
          status: "COMPLETED",
        });

        tracer.endSpan(rootSpan, {
          status: "OK",
          attributes: {
            complexity: executionPlan.complexity,
            requiresClarification: true,
            questionCount: executionPlan.clarifyingQuestions.length,
          },
        });
        this.traceStore.save(actor.userId, tracer.getSummary(runId));

        return {
          conversationId,
          userMessageId,
          assistantMessageId: assistantMessage.id,
          runId,
          model: targetModel,
          content: clarificationContent,
          usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          contextTelemetry,
          executionPlan,
          agentExecutions: finalizedOrch ? [finalizedOrch] : [orchExecution],
          clarifyingQuestions: executionPlan.clarifyingQuestions,
          partialFailures: [],
          toolExecutions: [],
          pendingApproval: null,
          createdAt: assistantMessage.createdAt,
        };
      }

      const localDate = formatLocalDate(new Date(), actor.timezone || "UTC");
      const windowStart = new Date();
      const windowEnd = new Date(windowStart.getTime() + 7 * 24 * 60 * 60 * 1000);

      // Step 5: Execute Phase 1 parallel specialist agents
      const gatherSteps = executionPlan.steps.filter((s) => s.phase === "PARALLEL_GATHER");
      const synthesisSteps = executionPlan.steps.filter((s) => s.phase === "SYNTHESIS");

      const agentExecutions: AgentExecutionRecordDto[] = [];
      const specialistOutputs: SpecialistOutput[] = [];
      const partialFailures: PartialAgentFailureDto[] = [];

      const gatherSettled = await Promise.allSettled(
        gatherSteps.map((step) =>
          this.specialistRunner.executeStep({
            actor,
            runId,
            requestId,
            modelName: targetModel,
            step,
            abortSignal: runController.signal,
            input: {
              agentName: step.agentName,
              taskBrief: step.taskBrief,
              userTimezone: actor.timezone || "UTC",
              localDate,
              planningWindowStart: windowStart.toISOString(),
              planningWindowEnd: windowEnd.toISOString(),
              maxItems: 10,
              constraints: [],
            },
          }),
        ),
      );

      const upstreamFindings: Record<string, unknown> = {};
      let existingEvents: ExistingCalendarSpan[] = [];
      let availableFreeSlots: CalendarSlotWindow[] = [];

      for (const settled of gatherSettled) {
        if (settled.status === "fulfilled") {
          const { executionRecord, output } = settled.value;
          agentExecutions.push(executionRecord);
          specialistOutputs.push(output);
          tracer.recordSpan({
            kind: "AGENT_HANDOFF",
            name: `agent.handoff.${output.agentName}`,
            parentSpanId: rootSpan.spanId,
            model: executionRecord.modelName,
            durationMs: executionRecord.durationMs ?? 0,
            status:
              output.status === "TIMED_OUT"
                ? "TIMED_OUT"
                : output.status === "FAILED"
                  ? "ERROR"
                  : "OK",
            attributes: {
              phase: "PARALLEL_GATHER",
              agentName: output.agentName,
              proposedActionCount: output.proposedActions.length,
              conflictCount: output.conflicts.length,
            },
          });

          if (output.status === "FAILED" || output.status === "TIMED_OUT") {
            partialFailures.push({
              agentName: output.agentName,
              status: output.status,
              message: output.warnings[0] ?? output.summary,
            });
          } else {
            Object.assign(upstreamFindings, output.data);
            if (Array.isArray(output.data.existingEvents)) {
              existingEvents = output.data.existingEvents as ExistingCalendarSpan[];
            }
            if (Array.isArray(output.data.freeSlots)) {
              availableFreeSlots = output.data.freeSlots as CalendarSlotWindow[];
            }
          }
        }
      }

      if (runController.signal.aborted) {
        throw new ServiceUnavailableError("Orchestration run was cancelled", "RUN_CANCELLED");
      }

      // Step 6: Execute Phase 2 Synthesis specialist (PLANNING) with gathered findings
      for (const step of synthesisSteps) {
        const outcome = await this.specialistRunner.executeStep({
          actor,
          runId,
          requestId,
          modelName: targetModel,
          step,
          abortSignal: runController.signal,
          input: {
            agentName: step.agentName,
            taskBrief: step.taskBrief,
            userTimezone: actor.timezone || "UTC",
            localDate,
            planningWindowStart: windowStart.toISOString(),
            planningWindowEnd: windowEnd.toISOString(),
            maxItems: 10,
            constraints: [],
            upstreamFindings,
          },
        });
        agentExecutions.push(outcome.executionRecord);
        specialistOutputs.push(outcome.output);
        tracer.recordSpan({
          kind: "AGENT_HANDOFF",
          name: `agent.handoff.${outcome.output.agentName}`,
          parentSpanId: rootSpan.spanId,
          model: outcome.executionRecord.modelName,
          durationMs: outcome.executionRecord.durationMs ?? 0,
          status:
            outcome.output.status === "TIMED_OUT"
              ? "TIMED_OUT"
              : outcome.output.status === "FAILED"
                ? "ERROR"
                : "OK",
          attributes: {
            phase: "SYNTHESIS",
            agentName: outcome.output.agentName,
            proposedActionCount: outcome.output.proposedActions.length,
            conflictCount: outcome.output.conflicts.length,
          },
        });
        if (outcome.output.status === "FAILED" || outcome.output.status === "TIMED_OUT") {
          partialFailures.push({
            agentName: outcome.output.agentName,
            status: outcome.output.status,
            message: outcome.output.warnings[0] ?? outcome.output.summary,
          });
        }
      }

      // Step 7: Deterministically resolve conflicts across all specialist proposals & existing calendar
      const allProposals: SpecialistProposedAction[] = specialistOutputs.flatMap(
        (out) => out.proposedActions,
      );
      const conflictResult = resolveActionPlanConflicts({
        proposals: allProposals,
        existingEvents,
        availableFreeSlots,
      });
      tracer.recordSpan({
        kind: "CONFLICT_RESOLUTION",
        name: "orchestrator.conflict_resolution",
        parentSpanId: rootSpan.spanId,
        durationMs: 0,
        status: "OK",
        attributes: {
          inputProposals: allProposals.length,
          resolvedProposals: conflictResult.resolvedActions.length,
          conflictsDetected: conflictResult.conflicts.length,
        },
      });

      // Step 8: Stage conflict-free state-changing proposals for explicit user approval (NEVER execute prematurely)
      let pendingApproval: ApprovalRequestDto | null = null;
      let stagedToolCalls: ToolCallRecordDto[] = [];

      if (conflictResult.resolvedActions.length > 0) {
        const staged = await this.toolExecutor.stageProposedActionsForRun({
          actor,
          runId,
          agentExecutionId: orchExecution.id,
          conversationId,
          requestId,
          proposals: conflictResult.resolvedActions,
        });
        pendingApproval = staged.approval;
        stagedToolCalls = staged.toolCalls;
        tracer.recordSpan({
          kind: "APPROVAL_GATE",
          name: "orchestrator.approval_gate",
          parentSpanId: rootSpan.spanId,
          durationMs: 0,
          status: pendingApproval ? "AWAITING_APPROVAL" : "OK",
          attributes: {
            stagedActionCount: pendingApproval?.actions.length ?? 0,
            approvalId: pendingApproval?.id ?? null,
          },
        });
      }

      // Step 9: Single bounded Gemini synthesis call grounded strictly in verified outputs & pending approvals
      const orchestrationContextBlock = buildOrchestratorSynthesisContext({
        executionPlan,
        specialistOutputs,
        conflictResult,
        pendingApproval,
        partialFailures,
      });

      const synthesisInstruction = `${systemInstruction}\n\n${buildLifeOsPolicyHeader({
        toolsEnabled: true,
      })}\n\n${orchestrationContextBlock}`;

      const synthesisSpan = tracer.startSpan({
        kind: "LLM_CALL",
        name: "orchestrator.synthesis",
        parentSpanId: rootSpan.spanId,
        model: targetModel,
      });
      const generated = await this.aiProvider.generateText({
        modelTier: input.modelTier,
        systemInstruction: synthesisInstruction,
        history,
        userMessage: input.message,
        temperature: input.temperature,
        maxOutputTokens: Math.min(input.maxOutputTokens ?? 1800, executionPlan.tokenBudget),
        abortSignal: runController.signal,
      });
      tracer.endSpan(synthesisSpan, {
        status: "OK",
        model: generated.model,
        usage: generated.usage,
      });

      // Step 10: Persist assistant message, finish ORCHESTRATOR execution, and update AgentRun
      const assistantMessage = await this.aiRepo.createMessage({
        conversationId,
        userId: actor.userId,
        role: "ASSISTANT",
        content: generated.content,
        metadataJson: {
          runId,
          model: generated.model,
          usage: generated.usage,
          contextTelemetry,
          orchestrationComplexity: executionPlan.complexity,
          delegatedAgents: executionPlan.steps.map((s) => s.agentName),
          pendingApprovalId: pendingApproval?.id ?? null,
          partialFailureCount: partialFailures.length,
        },
      });

      const durationMs = Math.max(0, Date.now() - startedAt);
      const finishedOrch = await this.orchRepo.finishAgentExecutionStep({
        executionId: orchExecution.id,
        userId: actor.userId,
        status: "COMPLETED",
        durationMs,
        promptTokens: generated.usage.promptTokens,
        completionTokens: generated.usage.completionTokens,
        outputSummary: {
          delegatedCount: executionPlan.steps.length,
          stagedActions: pendingApproval?.actions.length ?? 0,
          conflictsResolved: conflictResult.conflicts.length,
          partialFailures: partialFailures.length,
        },
      });

      await this.aiRepo.completeAgentRun({
        runId,
        responseMessageId: assistantMessage.id,
        modelName: generated.model,
        promptTokens: generated.usage.promptTokens,
        completionTokens: generated.usage.completionTokens,
        durationMs,
        status: pendingApproval ? "AWAITING_APPROVAL" : "COMPLETED",
      });

      const runDetail = await this.orchRepo.getAgentRunDetail(actor.userId, runId);

      tracer.endSpan(rootSpan, {
        status: pendingApproval ? "AWAITING_APPROVAL" : "OK",
        model: generated.model,
        attributes: {
          complexity: executionPlan.complexity,
          delegatedCount: executionPlan.steps.length,
          conflictsResolved: conflictResult.conflicts.length,
          partialFailureCount: partialFailures.length,
        },
      });
      this.traceStore.save(actor.userId, tracer.getSummary(runId));

      this.logger.info(
        {
          event: "ai.orchestration.completed",
          requestId,
          traceId: tracer.traceId,
          aiRunId: runId,
          actorHash: hashActorId(actor.userId),
          conversationId,
          complexity: executionPlan.complexity,
          delegatedAgents: executionPlan.steps.map((s) => s.agentName),
          stagedApprovalId: pendingApproval?.id ?? null,
          conflictsResolved: conflictResult.conflicts.length,
          partialFailureCount: partialFailures.length,
          promptTokens: generated.usage.promptTokens,
          completionTokens: generated.usage.completionTokens,
          estimatedCostUsd: estimateModelCostUsd(generated.model, generated.usage),
          durationMs,
        },
        "Multi-agent orchestration completed",
      );

      return {
        conversationId,
        userMessageId,
        assistantMessageId: assistantMessage.id,
        runId,
        model: generated.model,
        content: generated.content,
        usage: generated.usage,
        contextTelemetry,
        executionPlan,
        agentExecutions: [finishedOrch ?? orchExecution, ...agentExecutions],
        toolExecutions: runDetail?.toolCalls ?? stagedToolCalls,
        pendingApproval,
        clarifyingQuestions: [],
        partialFailures,
        createdAt: assistantMessage.createdAt,
      };
    } catch (error) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const isCancelled = runController.signal.aborted;
      const errMsg = error instanceof Error ? error.message : "Orchestration failed";

      await this.orchRepo.finishAgentExecutionStep({
        executionId: orchExecution.id,
        userId: actor.userId,
        status: isCancelled ? "TIMED_OUT" : "FAILED",
        durationMs,
        errorMessage: errMsg,
      });

      tracer.endSpan(rootSpan, {
        status: isCancelled ? "CANCELLED" : "ERROR",
        attributes: {
          errorCode: isCancelled ? "RUN_CANCELLED" : "ORCHESTRATION_FAILED",
        },
      });
      this.traceStore.save(actor.userId, tracer.getSummary(runId));

      if (isCancelled) {
        await this.orchRepo.markAgentRunCancelled(actor.userId, runId, durationMs);
        throw new ServiceUnavailableError("Orchestration run was cancelled", "RUN_CANCELLED");
      }
      await this.aiRepo.failAgentRun({
        runId,
        errorCode: "ORCHESTRATION_FAILED",
        errorMessage: errMsg,
        durationMs,
      });
      throw error;
    } finally {
      clearTimeout(deadlineTimer);
      bundle.abortSignal?.removeEventListener("abort", forwardExternalAbort);
      this.activeRunAbortControllers.delete(runId);
    }
  }

  /**
   * Prepares a conversation/run shell when /orchestrate is called directly,
   * reusing ContextRetrieverService so context filtering and history remain consistent.
   */
  async prepareAndOrchestrate(
    actor: AuthenticatedUserContext,
    input: AiChatRequest,
    requestId: string,
    abortSignal?: AbortSignal,
  ): Promise<AiChatResponseDto> {
    const conv = input.conversationId
      ? await this.aiRepo.findConversationById(actor.userId, input.conversationId)
      : await this.aiRepo.createConversation(actor.userId, input.message.slice(0, 60));

    if (!conv) {
      throw new NotFoundError("Conversation not found");
    }

    const userMessage = await this.aiRepo.createMessage({
      conversationId: conv.id,
      userId: actor.userId,
      role: "USER",
      content: input.message,
    });

    const targetModel = this.aiProvider.resolveModel(input.modelTier);
    const runId = await this.aiRepo.createAgentRun({
      userId: actor.userId,
      conversationId: conv.id,
      triggerMessageId: userMessage.id,
      requestId,
      modelName: targetModel,
      intentSummary: `orchestrate:${input.modelTier}`,
    });

    let systemInstruction = buildLifeOsPolicyHeader({ toolsEnabled: true });
    let contextTelemetry: AiContextTelemetry | undefined;

    if (this.contextRetriever) {
      const assembled = await this.contextRetriever.buildContextForUser({
        actor,
        query: input.message,
        filters: input.contextFilters,
      });
      systemInstruction = buildSystemInstructionFromContextXml(assembled.contextXml, {
        toolsEnabled: true,
      });
      contextTelemetry = assembled.telemetry;
    }

    return this.orchestrateTurn({
      actor,
      request: { ...input, orchestrationMode: "multi_agent" },
      requestId,
      conversationId: conv.id,
      userMessageId: userMessage.id,
      runId,
      history: [],
      systemInstruction,
      contextTelemetry,
      startedAt: Date.now(),
      abortSignal,
    });
  }
}

function buildOrchestratorSynthesisContext(params: {
  executionPlan: ExecutionPlanDto;
  specialistOutputs: readonly SpecialistOutput[];
  conflictResult: ReturnType<typeof resolveActionPlanConflicts>;
  pendingApproval: ApprovalRequestDto | null;
  partialFailures: readonly PartialAgentFailureDto[];
}): string {
  const sections: string[] = [
    `<user_data type="multi_agent_execution_summary" readonly="true">`,
    `Complexity: ${params.executionPlan.complexity} | Intent: ${params.executionPlan.primaryIntent}`,
  ];

  for (const out of params.specialistOutputs) {
    sections.push(`[Agent: ${out.agentName} | Status: ${out.status}]`);
    sections.push(`Summary: ${sanitizeUserDataFence(out.summary)}`);
    for (const insight of out.insights.slice(0, 6)) {
      sections.push(`- Insight: ${sanitizeUserDataFence(insight)}`);
    }
    for (const warn of out.warnings.slice(0, 4)) {
      sections.push(`- Warning: ${sanitizeUserDataFence(warn)}`);
    }
  }

  if (params.conflictResult.conflicts.length > 0) {
    sections.push("[Conflicts Resolved]");
    for (const c of params.conflictResult.conflicts) {
      sections.push(`- (${c.kind}) ${sanitizeUserDataFence(c.description)}`);
    }
  }

  if (params.pendingApproval) {
    sections.push(
      `[Staged Pending Approval ID: ${params.pendingApproval.id} | Expires: ${params.pendingApproval.expiresAt}]`,
    );
    sections.push(
      "CRITICAL: None of the actions below have been executed yet. Present them clearly as a proposed plan awaiting the user's explicit approval.",
    );
    for (const action of params.pendingApproval.actions) {
      sections.push(`- Proposed (${action.toolName}): ${sanitizeUserDataFence(action.summary)}`);
    }
  } else {
    sections.push("[No state-changing actions staged]");
  }

  if (params.partialFailures.length > 0) {
    sections.push("[Partial Failures]");
    for (const pf of params.partialFailures) {
      sections.push(`- ${pf.agentName} (${pf.status}): ${sanitizeUserDataFence(pf.message)}`);
    }
  }

  sections.push("</user_data>");
  return sections.join("\n");
}
