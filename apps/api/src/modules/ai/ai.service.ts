import {
  AiProviderError,
  buildLifeOsSystemInstruction,
  buildSystemInstructionFromContextXml,
  partitionConversationTurns,
  summarizeConversationHistory,
  type AiConversationTurn,
  type AiTextProvider,
} from "@lifeos/ai";
import type {
  AiChatRequest,
  AiChatResponseDto,
  AiContextPreviewDto,
  AiContextPreviewRequest,
  AiContextTelemetry,
  AiConversationDto,
  AiMessageDto,
  AiReindexNotesDto,
  ListConversationsQuery,
} from "@lifeos/shared";
import type { Logger } from "pino";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError, RateLimitError, ServiceUnavailableError } from "../../utils/errors.js";
import type { AiRepositoryPort } from "./ai.repository.js";
import type { ContextRetrieverService } from "./context/context-retriever.service.js";
import type { NoteRagService } from "./rag/note-rag.service.js";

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

export interface StreamChatCallbacks {
  onStatus: (status: string) => void;
  onDelta: (delta: string) => void;
  abortSignal?: AbortSignal;
}

export class AiService {
  constructor(
    private readonly aiRepo: AiRepositoryPort,
    private readonly aiProvider: AiTextProvider,
    private readonly logger: Logger,
    private readonly contextRetriever?: ContextRetrieverService,
    private readonly noteRagService?: NoteRagService,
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

    let systemInstruction: string;
    let contextTelemetry: AiContextTelemetry | undefined;

    if (this.contextRetriever) {
      const assembled = await this.contextRetriever.buildContextForUser({
        actor,
        query: input.message,
        filters: input.contextFilters,
        conversationSummary: activeSummary,
        summarizedHistoryTurns: olderTurns.length,
      });
      systemInstruction = buildSystemInstructionFromContextXml(assembled.contextXml);
      contextTelemetry = assembled.telemetry;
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
      systemInstruction,
      contextTelemetry,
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
      systemInstruction,
      contextTelemetry,
      startedAt,
    } = await this.prepareTurn(actor, input, requestId);

    try {
      const generated = await this.aiProvider.generateText({
        modelTier: input.modelTier,
        systemInstruction,
        history,
        userMessage: input.message,
        temperature: input.temperature,
        maxOutputTokens: input.maxOutputTokens,
        abortSignal,
      });

      const assistantMessage = await this.aiRepo.createMessage({
        conversationId: conversation.id,
        userId: actor.userId,
        role: "ASSISTANT",
        content: generated.content,
        metadataJson: {
          runId,
          model: generated.model,
          usage: generated.usage,
          contextTelemetry,
        },
      });

      const durationMs = Math.max(0, Date.now() - startedAt);
      await this.aiRepo.completeAgentRun({
        runId,
        responseMessageId: assistantMessage.id,
        modelName: generated.model,
        promptTokens: generated.usage.promptTokens,
        completionTokens: generated.usage.completionTokens,
        durationMs,
      });

      this.logger.info(
        {
          event: "ai.chat.completed",
          requestId,
          aiRunId: runId,
          userId: actor.userId,
          conversationId: conversation.id,
          provider: this.aiProvider.providerName,
          model: generated.model,
          promptTokens: generated.usage.promptTokens,
          completionTokens: generated.usage.completionTokens,
          totalTokens: generated.usage.totalTokens,
          contextTokens: contextTelemetry?.estimatedContextTokens ?? 0,
          includedNoteChunks: contextTelemetry?.includedNoteChunks ?? 0,
          durationMs,
          responseChars: generated.content.length,
        },
        "AI chat completed",
      );

      return {
        conversationId: conversation.id,
        userMessageId: userMessage.id,
        assistantMessageId: assistantMessage.id,
        runId,
        model: generated.model,
        content: generated.content,
        usage: generated.usage,
        contextTelemetry,
        createdAt: assistantMessage.createdAt,
      };
    } catch (error) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const { appError, errorCode } = mapProviderFailure(error);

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
          aiRunId: runId,
          userId: actor.userId,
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
      systemInstruction,
      contextTelemetry,
      startedAt,
    } = await this.prepareTurn(actor, input, requestId);

    callbacks.onStatus("Retrieving relevant context...");

    try {
      let finalResult:
        | {
            model: string;
            content: string;
            usage: { promptTokens: number; completionTokens: number; totalTokens: number };
          }
        | undefined;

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
      });

      this.logger.info(
        {
          event: "ai.chat.stream_completed",
          requestId,
          aiRunId: runId,
          userId: actor.userId,
          conversationId: conversation.id,
          provider: this.aiProvider.providerName,
          model: finalResult.model,
          promptTokens: finalResult.usage.promptTokens,
          completionTokens: finalResult.usage.completionTokens,
          totalTokens: finalResult.usage.totalTokens,
          contextTokens: contextTelemetry?.estimatedContextTokens ?? 0,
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
        createdAt: assistantMessage.createdAt,
      };
    } catch (error) {
      const durationMs = Math.max(0, Date.now() - startedAt);
      const { appError, errorCode } = mapProviderFailure(error);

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
          aiRunId: runId,
          userId: actor.userId,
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
