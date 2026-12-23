import type { AiTokenUsage, ApprovalRequestDto, ToolCallRecordDto } from "@lifeos/shared";
import type {
  AiGenerateWithToolsRequest,
  AiTextProvider,
  AiToolTurnMessage,
} from "../provider.types.js";
import { AiProviderError } from "../provider.types.js";
import { defaultLifeOsToolRegistry, type LifeOsToolRegistry } from "./tool-registry.js";
import type { RunToolLoopInput, RunToolLoopOutput, ToolTurnDispatcherPort } from "./tool.types.js";

const DEFAULT_MAX_ROUNDS = 4;
const DEFAULT_MAX_CALLS_PER_ROUND = 6;
const DEFAULT_TURN_DEADLINE_MS = 25_000;

function addUsage(acc: AiTokenUsage, delta: AiTokenUsage): AiTokenUsage {
  return {
    promptTokens: acc.promptTokens + delta.promptTokens,
    completionTokens: acc.completionTokens + delta.completionTokens,
    totalTokens: acc.totalTokens + delta.totalTokens,
  };
}

export class GeminiToolOrchestrator {
  constructor(
    private readonly aiProvider: AiTextProvider,
    private readonly dispatcher: ToolTurnDispatcherPort,
    private readonly registry: LifeOsToolRegistry = defaultLifeOsToolRegistry,
  ) {}

  async runToolCallingTurn(input: RunToolLoopInput): Promise<RunToolLoopOutput> {
    const startedAt = Date.now();
    const maxRounds = Math.max(1, Math.min(input.maxRounds ?? DEFAULT_MAX_ROUNDS, 8));
    const maxCallsPerRound = Math.max(
      1,
      Math.min(input.maxToolCallsPerRound ?? DEFAULT_MAX_CALLS_PER_ROUND, 10),
    );
    const turnDeadlineMs = Math.max(2000, input.turnDeadlineMs ?? DEFAULT_TURN_DEADLINE_MS);

    const selectedTools = this.registry.selectToolsForQuery(
      input.userMessage,
      input.selectionOptions ?? { allowedDomains: input.context.allowedDomains },
    );
    const toolDeclarations = this.registry.toGeminiDeclarations(selectedTools);

    // If provider does not support native function calling or no tools were selected, degrade cleanly
    if (!this.aiProvider.generateWithTools || toolDeclarations.length === 0) {
      const generated = await this.aiProvider.generateText({
        modelTier: input.modelTier,
        systemInstruction: input.systemInstruction,
        history: input.history,
        userMessage: input.userMessage,
        temperature: input.temperature,
        maxOutputTokens: input.maxOutputTokens,
        abortSignal: input.abortSignal,
      });
      return {
        model: generated.model,
        content: generated.content,
        usage: generated.usage,
        latencyMs: generated.latencyMs,
        roundsExecuted: 1,
        toolExecutions: [],
        pendingApproval: null,
      };
    }

    const toolTurns: AiToolTurnMessage[] = [];
    const toolExecutions: ToolCallRecordDto[] = [];
    let totalUsage: AiTokenUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    let latestModel = this.aiProvider.resolveModel(input.modelTier);
    let finalContent = "";
    let roundsExecuted = 0;

    for (let round = 0; round < maxRounds; round++) {
      if (input.abortSignal?.aborted) {
        throw new AiProviderError({
          code: "AI_TIMEOUT",
          message: "Tool loop aborted by client or deadline",
          statusCode: 504,
          retryable: false,
        });
      }

      const elapsed = Date.now() - startedAt;
      const remainingMs = turnDeadlineMs - elapsed;
      if (remainingMs <= 300) {
        break;
      }

      const isFinalForcedSummaryRound = round === maxRounds - 1;
      const req: AiGenerateWithToolsRequest = {
        modelTier: input.modelTier,
        systemInstruction: input.systemInstruction,
        history: input.history,
        userMessage: input.userMessage,
        toolDeclarations,
        toolTurns,
        toolMode: isFinalForcedSummaryRound ? "NONE" : "AUTO",
        temperature: input.temperature,
        maxOutputTokens: input.maxOutputTokens,
        timeoutMs: remainingMs,
        abortSignal: input.abortSignal,
      };

      const response = await this.aiProvider.generateWithTools(req);
      roundsExecuted += 1;
      latestModel = response.model || latestModel;
      totalUsage = addUsage(totalUsage, response.usage);

      const calls = response.functionCalls.slice(0, maxCallsPerRound);
      if (calls.length === 0 || isFinalForcedSummaryRound) {
        finalContent = response.content.trim();
        break;
      }

      toolTurns.push({
        role: "model",
        text: response.content || undefined,
        functionCalls: calls,
        rawParts: response.rawModelParts,
      });

      const responsesForRound: Array<{
        id?: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];

      for (const call of calls) {
        const outcome = await this.dispatcher.dispatchModelToolCall(call, input.context, round);
        if (outcome.toolCallRecord) {
          toolExecutions.push(outcome.toolCallRecord);
        }
        responsesForRound.push({
          id: call.id,
          name: call.name,
          response: outcome.functionResponse,
        });
      }

      toolTurns.push({
        role: "user",
        functionResponses: responsesForRound,
      });
    }

    let pendingApproval: ApprovalRequestDto | null = null;
    if (this.dispatcher.finalizePendingApprovals) {
      pendingApproval = await this.dispatcher.finalizePendingApprovals(input.context);
    }

    if (!finalContent) {
      if (pendingApproval) {
        finalContent = `I have prepared ${pendingApproval.actions.length} action(s) for your review. Please approve or reject the request before I make any changes.`;
      } else if (toolExecutions.length > 0) {
        finalContent =
          "I completed inspecting your LifeOS records, though I hit the step limit before formatting a full summary.";
      } else {
        throw new AiProviderError({
          code: "AI_EMPTY_RESPONSE",
          message: "Gemini returned an empty response without tool calls",
          statusCode: 503,
          retryable: false,
        });
      }
    }

    return {
      model: latestModel,
      content: finalContent,
      usage: totalUsage,
      latencyMs: Math.max(0, Date.now() - startedAt),
      roundsExecuted,
      toolExecutions,
      pendingApproval,
    };
  }
}
