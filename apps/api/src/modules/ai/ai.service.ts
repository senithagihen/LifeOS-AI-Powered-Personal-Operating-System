import {
  AiExecutionTracer,
  AiProviderError,
  buildLifeOsSystemInstruction,
  buildSystemInstructionFromContextXml,
  createDeterministicExecutionPlan,
  estimateModelCostUsd,
  GeminiToolOrchestrator,
  partitionConversationTurns,
  summarizeConversationHistory,
  type AiConversationTurn,
  type AiTextProvider,
} from "@lifeos/ai";
import type {
  AgentRunDetailDto,
  AiChatRequest,
  AiChatResponseDto,
  AiContextPreviewDto,
  AiContextPreviewRequest,
  AiContextTelemetry,
  AiConversationDto,
  AiMessageDto,
  AiReindexNotesDto,
  AiRunTraceSummaryDto,
  AiTraceSpanStatus,
  ApprovalDecisionRequest,
  ApprovalRequestDto,
  ListApprovalsQuery,
  ListConversationsQuery,
  ListToolCallsQuery,
  ToolCallRecordDto,
} from "@lifeos/shared";
import type { Logger } from "pino";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError, RateLimitError, ServiceUnavailableError } from "../../utils/errors.js";
import type { MultiAgentOrchestratorService } from "./agents/multi-agent-orchestrator.service.js";
import type { AiRepositoryPort } from "./ai.repository.js";
import type { ContextRetrieverService } from "./context/context-retriever.service.js";
import { AiRunTraceStore, createPinoTraceSink } from "./observability/trace-store.js";
import type { NoteRagService } from "./rag/note-rag.service.js";
import type { ToolExecutorService } from "./tools/tool-executor.service.js";

const MAX_LOADED_HISTORY_MESSAGES = 30;
const RECENT_VERBATIM_WINDOW = 8;

function buildConversationTitle(firstMessage: string): string {
  const clean = firstMessage.replace(/\s+/g, " ").trim();
  if (clean.length <= 60) return clean || "New Conversation";
  return `${clean.slice(0, 57)}...`;
}

function mapHistoryMessages(messages: AiMessageDto[]): AiConversationTurn[] {
  const turns: AiConversationTurn[] = [];
  for (const msg of messages) {
    if (msg.role === "USER") {
      turns.push({ role: "user", content: msg.content });
    } else if (msg.role === "ASSISTANT") {
      turns.push({ role: "assistant", content: msg.content });
    }
  }
  return turns;
}

function mapProviderFailure(error: unknown): {
  appError: RateLimitError | ServiceUnavailableError;
  errorCode: string;
} {
  if (error instanceof AiProviderError) {
    if (error.code === "AI_RATE_LIMITED") {
      return {
        appError: new RateLimitError("AI provider rate limit exceeded, please try again shortly"),
        errorCode: error.code,
      };
    }
    return {
      appError: new ServiceUnavailableError(
        "AI assistant is temporarily unavailable",
        "AI_UNAVAILABLE",
      ),
      errorCode: error.code,
    };
  }
  return {
    appError: new ServiceUnavailableError(
      "AI assistant is temporarily unavailable",
      "AI_UNAVAILABLE",
    ),
    errorCode: "AI_UNKNOWN_ERROR",
  };
}

function mapToolStatusToSpanStatus(status: ToolCallRecordDto["status"]): AiTraceSpanStatus {
  switch (status) {
    case "REJECTED":
      return "BLOCKED";
    case "FAILED":
      return "ERROR";
    case "PROPOSED":
      return "AWAITING_APPROVAL";
    default:
      return "OK";
  }
}

export interface StreamChatCallbacks {
  onStatus: (status: string) => void;
  onDelta: (delta: string) => void;
  onApprovalProposed?: (approval: ApprovalRequestDto) => void;
  abortSignal?: AbortSignal;
}

export class AiService {
  constructor(
    private readonly aiRepo: AiRepositoryPort,
    private readonly aiProvider: AiTextProvider,
    private readonly logger: Logger,
    private readonly contextRetriever?: ContextRetrieverService,
    private readonly noteRagService?: NoteRagService,
    private readonly toolExecutor?: ToolExecutorService,
    private readonly orchestrator?: MultiAgentOrchestratorService,
    private readonly traceStore: AiRunTraceStore = new AiRunTraceStore(),
  ) {}

  async listConversations(
    actor: AuthenticatedUserContext,
    query: ListConversationsQuery,
  ): Promise<{ items: AiConversationDto[]; total: number }> {
    return this.aiRepo.listConversations(actor.userId, query.page, query.limit);
  }

  async listMessages(
    actor: AuthenticatedUserContext,
    conversationId: string,
  ): Promise<AiMessageDto[]> {
    const conv = await this.aiRepo.findConversationById(actor.userId, conversationId);
    if (!conv) {
      throw new NotFoundError("Conversation not found");
    }
    return this.aiRepo.listRecentMessages(actor.userId, conversationId, 100);
  }

  async previewContext(
    actor: AuthenticatedUserContext,
    input: AiContextPreviewRequest,
  ): Promise<AiContextPreviewDto> {
    if (!this.contextRetriever) {
      throw new ServiceUnavailableError("Context retriever is not configured", "AI_UNAVAILABLE");
    }
    const assembled = await this.contextRetriever.buildContextForUser({
      actor,
      query: input.query,
      filters: input.filters,
    });
    return {
      telemetry: assembled.telemetry,
      retrievedNotes: assembled.selectedKnowledgeChunks.map((c) => ({
        noteId: c.noteId,
        title: c.title,
        chunkIndex: c.chunkIndex,
        headingPath: c.headingPath,
        score: Number(c.score.toFixed(4)),
      })),
    };
  }

  async reindexNotes(
    actor: AuthenticatedUserContext,
    noteIds?: string[],
  ): Promise<AiReindexNotesDto> {
    if (!this.noteRagService) {
      throw new ServiceUnavailableError("RAG service is not configured", "AI_UNAVAILABLE");
    }
    return this.noteRagService.reindexUserNotes(actor.userId, noteIds);
  }

  async listApprovals(
    actor: AuthenticatedUserContext,
    query: ListApprovalsQuery,
  ): Promise<{ items: ApprovalRequestDto[]; total: number }> {
    if (!this.toolExecutor) {
      throw new ServiceUnavailableError(
        "Tool execution service is not configured",
        "AI_UNAVAILABLE",
      );
    }
    return this.toolExecutor.listApprovals(actor, query);
  }

  async getApprovalById(
    actor: AuthenticatedUserContext,
    approvalId: string,
  ): Promise<ApprovalRequestDto> {
    if (!this.toolExecutor) {
      throw new ServiceUnavailableError(
        "Tool execution service is not configured",
        "AI_UNAVAILABLE",
      );
    }
    return this.toolExecutor.getApprovalById(actor, approvalId);
  }

  async decideApproval(
    actor: AuthenticatedUserContext,
    approvalId: string,
    input: ApprovalDecisionRequest,
    requestId: string,
  ): Promise<ApprovalRequestDto> {
    if (!this.toolExecutor) {
      throw new ServiceUnavailableError(
        "Tool execution service is not configured",
        "AI_UNAVAILABLE",
      );
    }
    return this.toolExecutor.decideApproval(actor, approvalId, input, requestId);
  }

  async listToolCalls(
    actor: AuthenticatedUserContext,
    query: ListToolCallsQuery,
  ): Promise<{ items: ToolCallRecordDto[]; total: number }> {
    if (!this.toolExecutor) {
      throw new ServiceUnavailableError(
        "Tool execution service is not configured",
        "AI_UNAVAILABLE",
      );
    }
    return this.toolExecutor.listToolCalls(actor, query);
  }

  async orchestrate(
    actor: AuthenticatedUserContext,
    input: AiChatRequest,
    requestId: string,
    abortSignal?: AbortSignal,
  ): Promise<AiChatResponseDto> {
    if (!this.orchestrator) {
      throw new ServiceUnavailableError(
        "Multi-agent orchestrator is not configured",
        "AI_UNAVAILABLE",
      );
    }
    return this.orchestrator.prepareAndOrchestrate(actor, input, requestId, abortSignal);
  }

  async getRunDetail(actor: AuthenticatedUserContext, runId: string): Promise<AgentRunDetailDto> {
    if (!this.orchestrator) {
      throw new ServiceUnavailableError(
        "Multi-agent orchestrator is not configured",
        "AI_UNAVAILABLE",
      );
    }
    const detail = await this.orchestrator.getRunDetail(actor, runId);
    if (!detail) {
      throw new NotFoundError("Agent run not found");
    }
    return detail;
  }

  async getRunTrace(actor: AuthenticatedUserContext, runId: string): Promise<AiRunTraceSummaryDto> {
    const cached = this.traceStore.getForUser(actor.userId, runId);
    if (cached) {
      return cached;
    }
    if (!this.orchestrator) {
      throw new NotFoundError("Agent run trace not found");
    }
    const detail = await this.orchestrator.getRunDetail(actor, runId);
    if (!detail) {
      throw new NotFoundError("Agent run trace not found");
    }
    const tracer = new AiExecutionTracer({
      userId: actor.userId,
      traceId: detail.run.id,
      runId: detail.run.id,
    });
    for (const step of detail.agentExecutions) {
      tracer.recordSpan({
        kind: step.agentName === "ORCHESTRATOR" ? "AI_REQUEST" : "AGENT_HANDOFF",
        name:
          step.agentName === "ORCHESTRATOR" ? "ai.orchestrate" : `agent.handoff.${step.agentName}`,
        model: step.modelName,
        durationMs: step.durationMs ?? 0,
        status:
          step.status === "TIMED_OUT" ? "TIMED_OUT" : step.status === "FAILED" ? "ERROR" : "OK",
        usage: {
          promptTokens: step.promptTokens,
          completionTokens: step.completionTokens,
          totalTokens: step.promptTokens + step.completionTokens,
        },
      });
    }
    for (const tool of detail.toolCalls) {
      tracer.recordSpan({
        kind: "TOOL_CALL",
        name: `tool.${tool.toolName}`,
        durationMs: tool.durationMs ?? 0,
        status: mapToolStatusToSpanStatus(tool.status),
        attributes: { approvalTier: tool.approvalTier, toolName: tool.toolName },
      });
    }
    return tracer.getSummary(detail.run.id);
  }

  async cancelRun(actor: AuthenticatedUserContext, runId: string): Promise<AgentRunDetailDto> {
    if (!this.orchestrator) {
      throw new ServiceUnavailableError(
        "Multi-agent orchestrator is not configured",
        "AI_UNAVAILABLE",
      );
    }
    const cancelled = await this.orchestrator.cancelRun(actor, runId);
    if (!cancelled) {
      throw new NotFoundError("Agent run not found");
    }
    return cancelled;
  }

  private async prepareTurn(
    actor: AuthenticatedUserContext,
    input: AiChatRequest,
    requestId: string,
  ) {
    let conversation: AiConversationDto;
    let rawHistory: AiConversationTurn[] = [];

    if (input.conversationId) {
      const existing = await this.aiRepo.findConversationById(actor.userId, input.conversationId);
      if (!existing) {
        throw new NotFoundError("Conversation not found");
      }
      conversation = existing;
      const priorMessages = await this.aiRepo.listRecentMessages(
        actor.userId,
        conversation.id,
        MAX_LOADED_HISTORY_MESSAGES,
      );
      rawHistory = mapHistoryMessages(priorMessages);
    } else {
      conversation = await this.aiRepo.createConversation(
        actor.userId,
        buildConversationTitle(input.message),
      );
    }

    const { olderTurns, recentTurns } = partitionConversationTurns(
      rawHistory,
      RECENT_VERBATIM_WINDOW,
    );

    let activeSummary = conversation.summary ?? null;
    if (olderTurns.length > 0) {
      activeSummary = await summarizeConversationHistory({
        aiProvider: this.aiProvider,
        existingSummary: activeSummary,
        olderTurns,
      });
      if (activeSummary) {
        await this.aiRepo.updateConversationSummary(actor.userId, conversation.id, activeSummary);
      }
    }

    const userMessage = await this.aiRepo.createMessage({
      conversationId: conversation.id,
      userId: actor.userId,
      role: "USER",
      content: input.message,
    });

    const targetModel = this.aiProvider.resolveModel(input.modelTier);
    const runId = await this.aiRepo.createAgentRun({
      userId: actor.userId,
      conversationId: conversation.id,
      triggerMessageId: userMessage.id,
      requestId,
      modelName: targetModel,
      intentSummary: `chat:${input.modelTier}`,
    });

    const tracer = new AiExecutionTracer({
      userId: actor.userId,
      traceId: requestId,
      runId,
      sinks: [createPinoTraceSink(this.logger)],
    });

    const toolsEnabled =
      input.enableTools !== false &&
      Boolean(this.toolExecutor) &&
      typeof this.aiProvider.generateWithTools === "function";

    let systemInstruction: string;
    let contextTelemetry: AiContextTelemetry | undefined;

    if (this.contextRetriever) {
      const ctxSpan = tracer.startSpan({
        kind: "CONTEXT_RETRIEVAL",
        name: "ai.context.retrieve",
      });
      const assembled = await this.contextRetriever.buildContextForUser({
        actor,
        query: input.message,
        filters: input.contextFilters,
        conversationSummary: activeSummary,
        summarizedHistoryTurns: olderTurns.length,
      });
      systemInstruction = buildSystemInstructionFromContextXml(assembled.contextXml, {
        toolsEnabled,
      });
      contextTelemetry = assembled.telemetry;
      tracer.endSpan(ctxSpan, {
        status: "OK",
        attributes: {
          estimatedContextTokens: contextTelemetry.estimatedContextTokens,
          includedTasks: contextTelemetry.includedTasks,
          includedEvents: contextTelemetry.includedEvents,
          includedNoteChunks: contextTelemetry.includedNoteChunks,
          summarizedHistoryTurns: contextTelemetry.summarizedHistoryTurns,
        },
      });
    } else {
      const contextSummary = await this.aiRepo.fetchUserContextSummary(
        actor.userId,
        actor.timezone,
      );
      systemInstruction = buildLifeOsSystemInstruction(contextSummary);
    }

    return {
      conversation,
      history: recentTurns,
      userMessage,
      runId,
      targetModel,
      toolsEnabled,
      systemInstruction,
      contextTelemetry,
      tracer,
      startedAt: Date.now(),
    };
  }

  async chat(
    actor: AuthenticatedUserContext,
    input: AiChatRequest,
    requestId: string,
    abortSignal?: AbortSignal,
  ): Promise<AiChatResponseDto> {
    const {
      conversation,
      history,
      userMessage,
      runId,
      targetModel,
      toolsEnabled,
      systemInstruction,
      contextTelemetry,
      tracer,
      startedAt,
    } = await this.prepareTurn(actor, input, requestId);

    if (this.orchestrator && input.orchestrationMode !== "direct") {
      const shouldOrchestrate =
        input.orchestrationMode === "multi_agent" ||
        createDeterministicExecutionPlan(input.message).complexity === "MULTI_AGENT";

      if (shouldOrchestrate) {
        try {
          return await this.orchestrator.orchestrateTurn({
            actor,
            request: input,
            requestId,
            conversationId: conversation.id,
            userMessageId: userMessage.id,
            runId,
            history,
            systemInstruction,
            contextTelemetry,
            startedAt,
            tracer,
            abortSignal,
          });
        } catch (error) {
          const { appError } = mapProviderFailure(error);
          if (error instanceof AiProviderError) {
            throw appError;
          }
          throw error;
        }
      }
    }

    const rootSpan = tracer.startSpan({
      kind: "AI_REQUEST",
      name: "ai.chat",
      model: targetModel,
      attributes: {
        modelTier: input.modelTier,
        toolsEnabled,
        orchestrationMode: input.orchestrationMode,
      },
    });

    try {
      let generatedContent: string;
      let resolvedModel: string;
      let usage: { promptTokens: number; completionTokens: number; totalTokens: number };
      let toolExecutions: ToolCallRecordDto[] | undefined;
      let pendingApproval: ApprovalRequestDto | null = null;

      if (toolsEnabled && this.toolExecutor) {
        const loopSpan = tracer.startSpan({
          kind: "LLM_CALL",
          name: "ai.tool_loop",
          parentSpanId: rootSpan.spanId,
          model: targetModel,
        });
        const orchestrator = new GeminiToolOrchestrator(
          this.aiProvider,
          this.toolExecutor.createTurnDispatcher(targetModel, input.message),
        );
        const loopResult = await orchestrator.runToolCallingTurn({
          modelTier: input.modelTier,
          systemInstruction,
          history,
          userMessage: input.message,
          temperature: input.temperature,
          maxOutputTokens: input.maxOutputTokens,
          abortSignal,
          context: {
            userId: actor.userId,
            userTimezone: actor.timezone,
            userRole: actor.role,
            requestId,
            aiRunId: runId,
            conversationId: conversation.id,
            allowedDomains: input.allowedToolDomains,
          },
          selectionOptions: {
            allowedDomains: input.allowedToolDomains,
          },
        });
        generatedContent = loopResult.content;
        resolvedModel = loopResult.model;
        usage = loopResult.usage;
        toolExecutions = loopResult.toolExecutions;
        pendingApproval = loopResult.pendingApproval;
        tracer.endSpan(loopSpan, {
          status: "OK",
          model: resolvedModel,
          usage,
          attributes: { roundsExecuted: loopResult.roundsExecuted },
        });
        for (const tc of toolExecutions) {
          tracer.recordSpan({
            kind: "TOOL_CALL",
            name: `tool.${tc.toolName}`,
            parentSpanId: rootSpan.spanId,
            durationMs: tc.durationMs ?? 0,
            status: mapToolStatusToSpanStatus(tc.status),
            attributes: { approvalTier: tc.approvalTier, toolName: tc.toolName },
          });
        }
      } else {
        const llmSpan = tracer.startSpan({
          kind: "LLM_CALL",
          name: "ai.llm.generate",
          parentSpanId: rootSpan.spanId,
          model: targetModel,
        });
        const generated = await this.aiProvider.generateText({
          modelTier: input.modelTier,
          systemInstruction,
          history,
          userMessage: input.message,
          temperature: input.temperature,
          maxOutputTokens: input.maxOutputTokens,
          abortSignal,
        });
        generatedContent = generated.content;
        resolvedModel = generated.model;
        usage = generated.usage;
        tracer.endSpan(llmSpan, {
          status: "OK",
          model: resolvedModel,
          usage,
        });
      }

      const assistantMessage = await this.aiRepo.createMessage({
        conversationId: conversation.id,
        userId: actor.userId,
        role: "ASSISTANT",
        content: generatedContent,
        metadataJson: {
          runId,
          model: resolvedModel,
          usage,
          contextTelemetry,
          toolCallCount: toolExecutions?.length ?? 0,
          pendingApprovalId: pendingApproval?.id ?? null,
        },
      });

      const durationMs = Math.max(0, Date.now() - startedAt);
      await this.aiRepo.completeAgentRun({
        runId,
        responseMessageId: assistantMessage.id,
        modelName: resolvedModel,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
        durationMs,
        status: pendingApproval ? "AWAITING_APPROVAL" : "COMPLETED",
      });

      tracer.endSpan(rootSpan, {
        status: pendingApproval ? "AWAITING_APPROVAL" : "OK",
        model: resolvedModel,
        attributes: {
          toolCallsExecuted: toolExecutions?.length ?? 0,
          responseChars: generatedContent.length,
        },
      });
      this.traceStore.save(actor.userId, tracer.getSummary(runId));

      this.logger.info(
        {
          event: "ai.chat.completed",
          requestId,
          traceId: tracer.traceId,
          aiRunId: runId,
          actorHash: tracer.actorHash,
          conversationId: conversation.id,
          provider: this.aiProvider.providerName,
          model: resolvedModel,
          promptTokens: usage.promptTokens,
          completionTokens: usage.completionTokens,
          totalTokens: usage.totalTokens,
          estimatedCostUsd: estimateModelCostUsd(resolvedModel, usage),
          contextTokens: contextTelemetry?.estimatedContextTokens ?? 0,
          includedNoteChunks: contextTelemetry?.includedNoteChunks ?? 0,
          toolCallsExecuted: toolExecutions?.length ?? 0,
          pendingApprovalId: pendingApproval?.id ?? null,
          durationMs,
          responseChars: generatedContent.length,
        },
        "AI chat completed",
      );

      return {
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
        runId,
        model: resolvedModel,
        content: generatedContent,
        usage,
        contextTelemetry,
        toolExecutions,
        pendingApproval,
        createdAt: assistantMessage.createdAt,
      };
    } catch (error) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const { appError, errorCode } = mapProviderFailure(error);

      tracer.endSpan(rootSpan, {
        status: "ERROR",
        attributes: { errorCode },
      });
      this.traceStore.save(actor.userId, tracer.getSummary(runId));

      await this.aiRepo.failAgentRun({
        runId,
        errorCode,
        errorMessage: appError.message,
        durationMs,
      });

      this.logger.warn(
        {
          event: "ai.chat.failed",
          requestId,
          traceId: tracer.traceId,
          aiRunId: runId,
          actorHash: tracer.actorHash,
          conversationId: conversation.id,
          provider: this.aiProvider.providerName,
          errorCode,
          durationMs,
        },
        "AI chat failed",
      );

      throw appError;
    }
  }

  async streamChat(
    actor: AuthenticatedUserContext,
    input: AiChatRequest,
    requestId: string,
    callbacks: StreamChatCallbacks,
  ): Promise<AiChatResponseDto> {
    const {
      conversation,
      history,
      userMessage,
      runId,
      targetModel,
      toolsEnabled,
      systemInstruction,
      contextTelemetry,
      tracer,
      startedAt,
    } = await this.prepareTurn(actor, input, requestId);

    if (this.orchestrator && input.orchestrationMode !== "direct") {
      const shouldOrchestrate =
        input.orchestrationMode === "multi_agent" ||
        createDeterministicExecutionPlan(input.message).complexity === "MULTI_AGENT";

      if (shouldOrchestrate) {
        callbacks.onStatus("Coordinating specialist agents...");
        try {
          const result = await this.orchestrator.orchestrateTurn({
            actor,
            request: input,
            requestId,
            conversationId: conversation.id,
            userMessageId: userMessage.id,
            runId,
            history,
            systemInstruction,
            contextTelemetry,
            startedAt,
            tracer,
            abortSignal: callbacks.abortSignal,
          });
          callbacks.onDelta(result.content);
          if (result.pendingApproval) {
            callbacks.onApprovalProposed?.(result.pendingApproval);
          }
          return result;
        } catch (error) {
          const { appError } = mapProviderFailure(error);
          if (error instanceof AiProviderError) {
            throw appError;
          }
          throw error;
        }
      }
    }

    callbacks.onStatus("Retrieving relevant context...");

    const streamSpan = tracer.startSpan({
      kind: "AI_REQUEST",
      name: "ai.stream",
      model: targetModel,
      attributes: { modelTier: input.modelTier, toolsEnabled },
    });

    try {
      let finalResult:
        | {
            model: string;
            content: string;
            usage: { promptTokens: number; completionTokens: number; totalTokens: number };
          }
        | undefined;
      let toolExecutions: ToolCallRecordDto[] | undefined;
      let pendingApproval: ApprovalRequestDto | null = null;

      if (toolsEnabled && this.toolExecutor) {
        callbacks.onStatus("Coordinating authorized tools...");
        const orchestrator = new GeminiToolOrchestrator(
          this.aiProvider,
          this.toolExecutor.createTurnDispatcher(targetModel, input.message),
        );
        const loopResult = await orchestrator.runToolCallingTurn({
          modelTier: input.modelTier,
          systemInstruction,
          history,
          userMessage: input.message,
          temperature: input.temperature,
          maxOutputTokens: input.maxOutputTokens,
          abortSignal: callbacks.abortSignal,
          context: {
            userId: actor.userId,
            userTimezone: actor.timezone,
            userRole: actor.role,
            requestId,
            aiRunId: runId,
            conversationId: conversation.id,
            allowedDomains: input.allowedToolDomains,
          },
          selectionOptions: {
            allowedDomains: input.allowedToolDomains,
          },
        });
        callbacks.onDelta(loopResult.content);
        if (loopResult.pendingApproval) {
          callbacks.onApprovalProposed?.(loopResult.pendingApproval);
        }
        toolExecutions = loopResult.toolExecutions;
        pendingApproval = loopResult.pendingApproval;
        finalResult = {
          model: loopResult.model,
          content: loopResult.content,
          usage: loopResult.usage,
        };
      } else {
        for await (const chunk of this.aiProvider.streamText({
          modelTier: input.modelTier,
          systemInstruction,
          history,
          userMessage: input.message,
          temperature: input.temperature,
          maxOutputTokens: input.maxOutputTokens,
          abortSignal: callbacks.abortSignal,
        })) {
          if (chunk.type === "delta") {
            callbacks.onDelta(chunk.text);
          } else {
            finalResult = chunk.response;
          }
        }
      }

      if (!finalResult) {
        throw new AiProviderError({
          code: "AI_EMPTY_RESPONSE",
          message: "Stream terminated without final result",
        });
      }

      const assistantMessage = await this.aiRepo.createMessage({
        conversationId: conversation.id,
        userId: actor.userId,
        role: "ASSISTANT",
        content: finalResult.content,
        metadataJson: {
          runId,
          model: finalResult.model,
          usage: finalResult.usage,
          contextTelemetry,
          toolCallCount: toolExecutions?.length ?? 0,
          pendingApprovalId: pendingApproval?.id ?? null,
          streamed: true,
        },
      });

      const durationMs = Math.max(0, Date.now() - startedAt);
      await this.aiRepo.completeAgentRun({
        runId,
        responseMessageId: assistantMessage.id,
        modelName: finalResult.model,
        promptTokens: finalResult.usage.promptTokens,
        completionTokens: finalResult.usage.completionTokens,
        durationMs,
        status: pendingApproval ? "AWAITING_APPROVAL" : "COMPLETED",
      });

      tracer.endSpan(streamSpan, {
        status: pendingApproval ? "AWAITING_APPROVAL" : "OK",
        model: finalResult.model,
        usage: finalResult.usage,
      });
      this.traceStore.save(actor.userId, tracer.getSummary(runId));

      this.logger.info(
        {
          event: "ai.chat.stream_completed",
          requestId,
          traceId: tracer.traceId,
          aiRunId: runId,
          actorHash: tracer.actorHash,
          conversationId: conversation.id,
          provider: this.aiProvider.providerName,
          model: finalResult.model,
          promptTokens: finalResult.usage.promptTokens,
          completionTokens: finalResult.usage.completionTokens,
          totalTokens: finalResult.usage.totalTokens,
          estimatedCostUsd: estimateModelCostUsd(finalResult.model, finalResult.usage),
          contextTokens: contextTelemetry?.estimatedContextTokens ?? 0,
          toolCallsExecuted: toolExecutions?.length ?? 0,
          durationMs,
          responseChars: finalResult.content.length,
        },
        "AI chat stream completed",
      );

      return {
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
        runId,
        model: finalResult.model,
        content: finalResult.content,
        usage: finalResult.usage,
        contextTelemetry,
        toolExecutions,
        pendingApproval,
        createdAt: assistantMessage.createdAt,
      };
    } catch (error) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const { appError, errorCode } = mapProviderFailure(error);

      tracer.endSpan(streamSpan, { status: "ERROR", attributes: { errorCode } });
      this.traceStore.save(actor.userId, tracer.getSummary(runId));

      await this.aiRepo.failAgentRun({
        runId,
        errorCode,
        errorMessage: appError.message,
        durationMs,
      });

      this.logger.warn(
        {
          event: "ai.chat.stream_failed",
          requestId,
          traceId: tracer.traceId,
          aiRunId: runId,
          actorHash: tracer.actorHash,
          conversationId: conversation.id,
          provider: this.aiProvider.providerName,
          errorCode,
          durationMs,
        },
        "AI chat stream failed",
      );

      throw appError;
    }
  }
}
