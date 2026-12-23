import {
  FunctionCallingConfigMode,
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type GenerateContentConfig,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Part,
} from "@google/genai";
import type { AiModelTier, AiTokenUsage } from "@lifeos/shared";
import {
  AiProviderError,
  type AiConversationTurn,
  type AiGenerateRequest,
  type AiGenerateResponse,
  type AiGenerateWithToolsRequest,
  type AiGenerateWithToolsResponse,
  type AiModelFunctionCall,
  type AiStreamChunk,
  type AiTextProvider,
  type AiToolCallingMode,
  type AiToolTurnMessage,
} from "../provider.types.js";
import {
  GeminiClientConfigSchema,
  type GeminiClientConfig,
  type GeminiClientConfigInput,
} from "./gemini.config.js";

export interface GeminiModelsPort {
  generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
  generateContentStream(
    params: GenerateContentParameters,
  ): Promise<AsyncGenerator<GenerateContentResponse>>;
}

export interface GeminiAiProviderDeps {
  modelsClient?: GeminiModelsPort;
  sleep?: (ms: number) => Promise<void>;
}

const TRANSIENT_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const record = error as Record<string, unknown>;
  if (typeof record.status === "number") return record.status;
  if (typeof record.statusCode === "number") return record.statusCode;
  if (typeof record.code === "number") return record.code;
  return undefined;
}

function isAbortOrTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === "AbortError" ||
    error.name === "TimeoutError" ||
    error.message.toLowerCase().includes("timeout") ||
    error.message.toLowerCase().includes("aborted")
  );
}

function isTransientError(error: unknown): boolean {
  if (error instanceof AiProviderError) return error.retryable;
  if (isAbortOrTimeout(error)) return false;
  const status = extractStatusCode(error);
  if (status !== undefined) {
    return TRANSIENT_HTTP_STATUSES.has(status);
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return msg.includes("network") || msg.includes("econnreset") || msg.includes("fetch failed");
  }
  return false;
}

function mapToAiProviderError(error: unknown): AiProviderError {
  if (error instanceof AiProviderError) return error;

  if (isAbortOrTimeout(error)) {
    return new AiProviderError({
      code: "AI_TIMEOUT",
      message: "Gemini request timed out before completing",
      statusCode: 504,
      retryable: false,
      cause: error,
    });
  }

  const status = extractStatusCode(error);
  if (status === 429) {
    return new AiProviderError({
      code: "AI_RATE_LIMITED",
      message: "Gemini rate limit exceeded",
      statusCode: 429,
      retryable: true,
      cause: error,
    });
  }

  return new AiProviderError({
    code: "AI_UPSTREAM_ERROR",
    message: "Gemini provider failed to generate a response",
    statusCode: 503,
    retryable: status !== undefined ? TRANSIENT_HTTP_STATUSES.has(status) : false,
    cause: error,
  });
}

function mapHistoryToContents(history: AiConversationTurn[], userMessage: string): Content[] {
  const contents: Content[] = history.map((turn) => ({
    role: turn.role === "assistant" ? "model" : "user",
    parts: [{ text: turn.content }],
  }));
  contents.push({
    role: "user",
    parts: [{ text: userMessage }],
  });
  return contents;
}

function mapToolTurnsToContents(toolTurns: AiToolTurnMessage[] = []): Content[] {
  return toolTurns.map((turn): Content => {
    if (turn.role === "model") {
      if (turn.rawParts && turn.rawParts.length > 0) {
        return {
          role: "model",
          parts: turn.rawParts as Part[],
        };
      }
      const parts: Part[] = [];
      if (turn.text) {
        parts.push({ text: turn.text });
      }
      for (const call of turn.functionCalls) {
        parts.push({
          functionCall: {
            id: call.id,
            name: call.name,
            args: call.args,
          },
        });
      }
      return { role: "model", parts };
    }

    return {
      role: "user",
      parts: turn.functionResponses.map((fr) => ({
        functionResponse: {
          id: fr.id,
          name: fr.name,
          response: fr.response,
        },
      })),
    };
  });
}

function mapCallingMode(mode?: AiToolCallingMode): FunctionCallingConfigMode {
  if (mode === "ANY") return FunctionCallingConfigMode.ANY;
  if (mode === "NONE") return FunctionCallingConfigMode.NONE;
  return FunctionCallingConfigMode.AUTO;
}

function extractFunctionCalls(response: GenerateContentResponse): AiModelFunctionCall[] {
  const calls = response.functionCalls ?? [];
  const normalized: AiModelFunctionCall[] = [];
  for (const call of calls) {
    if (!call.name) continue;
    normalized.push({
      id: call.id,
      name: call.name,
      args:
        call.args && typeof call.args === "object" && !Array.isArray(call.args) ? call.args : {},
    });
  }
  return normalized;
}

function extractUsage(usageMetadata: GenerateContentResponse["usageMetadata"]): AiTokenUsage {
  const promptTokens = usageMetadata?.promptTokenCount ?? 0;
  const completionTokens = usageMetadata?.candidatesTokenCount ?? 0;
  const totalTokens = usageMetadata?.totalTokenCount ?? promptTokens + completionTokens;
  return {
    promptTokens,
    completionTokens,
    totalTokens,
  };
}

export class GeminiAiProvider implements AiTextProvider {
  public readonly providerName = "google-gemini";
  private readonly config: GeminiClientConfig;
  private readonly modelsClient?: GeminiModelsPort;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(configInput: GeminiClientConfigInput, deps: GeminiAiProviderDeps = {}) {
    this.config = GeminiClientConfigSchema.parse(configInput);
    this.sleep = deps.sleep ?? defaultSleep;

    if (deps.modelsClient) {
      this.modelsClient = deps.modelsClient;
    } else if (this.config.apiKey) {
      const client = new GoogleGenAI({
        apiKey: this.config.apiKey,
        httpOptions: { timeout: this.config.timeoutMs },
      });
      this.modelsClient = client.models;
    }
  }

  resolveModel(tier: AiModelTier): string {
    return tier === "reasoning" ? this.config.reasoningModel : this.config.fastModel;
  }

  private requireModelsClient(): GeminiModelsPort {
    if (!this.modelsClient) {
      throw new AiProviderError({
        code: "AI_NOT_CONFIGURED",
        message: "Gemini API key is not configured on the server",
        statusCode: 503,
        retryable: false,
      });
    }
    return this.modelsClient;
  }

  private buildGenerateParams(
    request: AiGenerateRequest,
    abortSignal: AbortSignal,
  ): GenerateContentParameters {
    const model = this.resolveModel(request.modelTier);
    const config: GenerateContentConfig = {
      systemInstruction: request.systemInstruction,
      temperature: request.temperature ?? this.config.defaultTemperature,
      maxOutputTokens: request.maxOutputTokens ?? this.config.defaultMaxOutputTokens,
      httpOptions: { timeout: request.timeoutMs ?? this.config.timeoutMs },
      abortSignal,
    };

    return {
      model,
      contents: mapHistoryToContents(request.history, request.userMessage),
      config,
    };
  }

  private computeBackoffMs(attempt: number): number {
    const exp = this.config.retryBaseDelayMs * 2 ** attempt;
    const jitter = Math.floor(Math.random() * Math.max(25, this.config.retryBaseDelayMs / 2));
    return exp + jitter;
  }

  async generateText(request: AiGenerateRequest): Promise<AiGenerateResponse> {
    const models = this.requireModelsClient();
    const timeoutMs = request.timeoutMs ?? this.config.timeoutMs;
    const startedAt = Date.now();
    const resolvedModel = this.resolveModel(request.modelTier);

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const externalSignal = request.abortSignal;
      const forwardAbort = () => controller.abort();
      externalSignal?.addEventListener("abort", forwardAbort, { once: true });

      try {
        const params = this.buildGenerateParams(request, controller.signal);
        const response = await models.generateContent(params);
        const content = response.text?.trim() ?? "";
        if (!content) {
          throw new AiProviderError({
            code: "AI_EMPTY_RESPONSE",
            message: "Gemini returned an empty response",
            statusCode: 503,
            retryable: false,
          });
        }

        return {
          model: response.modelVersion || resolvedModel,
          content,
          usage: extractUsage(response.usageMetadata),
          latencyMs: Math.max(0, Date.now() - startedAt),
        };
      } catch (error) {
        lastError = error;
        const canRetry = attempt < this.config.maxRetries && isTransientError(error);
        if (!canRetry) {
          throw mapToAiProviderError(error);
        }
        await this.sleep(this.computeBackoffMs(attempt));
      } finally {
        clearTimeout(timer);
        externalSignal?.removeEventListener("abort", forwardAbort);
      }
    }

    throw mapToAiProviderError(lastError);
  }

  async generateWithTools(
    request: AiGenerateWithToolsRequest,
  ): Promise<AiGenerateWithToolsResponse> {
    const models = this.requireModelsClient();
    const timeoutMs = request.timeoutMs ?? this.config.timeoutMs;
    const startedAt = Date.now();
    const resolvedModel = this.resolveModel(request.modelTier);

    const functionDeclarations: FunctionDeclaration[] = request.toolDeclarations.map((decl) => ({
      name: decl.name,
      description: decl.description,
      parametersJsonSchema: decl.parametersJsonSchema,
    }));

    const mode = mapCallingMode(request.toolMode);
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const externalSignal = request.abortSignal;
      const forwardAbort = () => controller.abort();
      externalSignal?.addEventListener("abort", forwardAbort, { once: true });

      try {
        const contents: Content[] = [
          ...mapHistoryToContents(request.history, request.userMessage),
          ...mapToolTurnsToContents(request.toolTurns),
        ];

        const config: GenerateContentConfig = {
          systemInstruction: request.systemInstruction,
          temperature: request.temperature ?? this.config.defaultTemperature,
          maxOutputTokens: request.maxOutputTokens ?? this.config.defaultMaxOutputTokens,
          httpOptions: { timeout: timeoutMs },
          abortSignal: controller.signal,
          tools: functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined,
          toolConfig:
            functionDeclarations.length > 0
              ? {
                  functionCallingConfig: {
                    mode,
                    allowedFunctionNames:
                      mode === FunctionCallingConfigMode.ANY
                        ? request.allowedFunctionNames
                        : undefined,
                  },
                }
              : undefined,
        };

        const response = await models.generateContent({
          model: resolvedModel,
          contents,
          config,
        });

        const functionCalls = extractFunctionCalls(response);
        const content = response.text?.trim() ?? "";

        if (!content && functionCalls.length === 0) {
          throw new AiProviderError({
            code: "AI_EMPTY_RESPONSE",
            message: "Gemini returned neither text nor tool calls",
            statusCode: 503,
            retryable: false,
          });
        }

        const rawModelParts = response.candidates?.[0]?.content?.parts;

        return {
          model: response.modelVersion || resolvedModel,
          content,
          functionCalls,
          rawModelParts,
          usage: extractUsage(response.usageMetadata),
          latencyMs: Math.max(0, Date.now() - startedAt),
        };
      } catch (error) {
        lastError = error;
        const canRetry = attempt < this.config.maxRetries && isTransientError(error);
        if (!canRetry) {
          throw mapToAiProviderError(error);
        }
        await this.sleep(this.computeBackoffMs(attempt));
      } finally {
        clearTimeout(timer);
        externalSignal?.removeEventListener("abort", forwardAbort);
      }
    }

    throw mapToAiProviderError(lastError);
  }

  async *streamText(request: AiGenerateRequest): AsyncGenerator<AiStreamChunk> {
    const models = this.requireModelsClient();
    const timeoutMs = request.timeoutMs ?? this.config.timeoutMs;
    const startedAt = Date.now();
    const resolvedModel = this.resolveModel(request.modelTier);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const externalSignal = request.abortSignal;
    const forwardAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", forwardAbort, { once: true });

    try {
      let stream: AsyncGenerator<GenerateContentResponse> | undefined;
      let attempt = 0;

      while (true) {
        try {
          const params = this.buildGenerateParams(request, controller.signal);
          stream = await models.generateContentStream(params);
          break;
        } catch (error) {
          const canRetry = attempt < this.config.maxRetries && isTransientError(error);
          if (!canRetry) {
            throw mapToAiProviderError(error);
          }
          await this.sleep(this.computeBackoffMs(attempt));
          attempt += 1;
        }
      }

      let fullText = "";
      let latestModel = resolvedModel;
      let latestUsage: AiTokenUsage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };

      for await (const chunk of stream) {
        if (chunk.modelVersion) {
          latestModel = chunk.modelVersion;
        }
        if (chunk.usageMetadata) {
          latestUsage = extractUsage(chunk.usageMetadata);
        }
        const delta = chunk.text ?? "";
        if (delta.length > 0) {
          fullText += delta;
          yield { type: "delta", text: delta };
        }
      }

      const trimmed = fullText.trim();
      if (!trimmed) {
        throw new AiProviderError({
          code: "AI_EMPTY_RESPONSE",
          message: "Gemini stream completed without generated text",
          statusCode: 503,
          retryable: false,
        });
      }

      yield {
        type: "done",
        response: {
          model: latestModel,
          content: trimmed,
          usage: latestUsage,
          latencyMs: Math.max(0, Date.now() - startedAt),
        },
      };
    } catch (error) {
      throw mapToAiProviderError(error);
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", forwardAbort);
    }
  }
}

export function createGeminiAiProvider(
  configInput: GeminiClientConfigInput,
  deps?: GeminiAiProviderDeps,
): AiTextProvider {
  return new GeminiAiProvider(configInput, deps);
}
