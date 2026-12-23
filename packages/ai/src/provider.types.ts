import type { AiModelTier, AiTokenUsage } from "@lifeos/shared";

export type AiConversationRole = "user" | "assistant";

export interface AiConversationTurn {
  role: AiConversationRole;
  content: string;
}

export interface AiModelFunctionCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AiToolDeclaration {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
}

export type AiToolTurnMessage =
  | {
      role: "model";
      text?: string;
      functionCalls: AiModelFunctionCall[];
      rawParts?: unknown[];
    }
  | {
      role: "user";
      functionResponses: Array<{
        id?: string;
        name: string;
        response: Record<string, unknown>;
      }>;
    };

export type AiToolCallingMode = "AUTO" | "ANY" | "NONE";

export interface AiGenerateRequest {
  modelTier: AiModelTier;
  systemInstruction: string;
  history: AiConversationTurn[];
  userMessage: string;
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  abortSignal?: AbortSignal;
}

export interface AiGenerateWithToolsRequest extends AiGenerateRequest {
  toolDeclarations: AiToolDeclaration[];
  toolTurns?: AiToolTurnMessage[];
  toolMode?: AiToolCallingMode;
  allowedFunctionNames?: string[];
}

export interface AiGenerateResponse {
  model: string;
  content: string;
  usage: AiTokenUsage;
  latencyMs: number;
}

export interface AiGenerateWithToolsResponse {
  model: string;
  content: string;
  functionCalls: AiModelFunctionCall[];
  rawModelParts?: unknown[];
  usage: AiTokenUsage;
  latencyMs: number;
}

export type AiStreamChunk =
  { type: "delta"; text: string } | { type: "done"; response: AiGenerateResponse };

export interface AiEmbeddingProvider {
  readonly providerName: string;
  readonly embeddingModel: string;
  readonly dimensions: number;
  isConfigured(): boolean;
  embedTexts(texts: string[], abortSignal?: AbortSignal): Promise<number[][]>;
  embedQuery(text: string, abortSignal?: AbortSignal): Promise<number[]>;
}

export type AiProviderErrorCode =
  | "AI_NOT_CONFIGURED"
  | "AI_TIMEOUT"
  | "AI_RATE_LIMITED"
  | "AI_UPSTREAM_ERROR"
  | "AI_EMPTY_RESPONSE";

export class AiProviderError extends Error {
  public readonly code: AiProviderErrorCode;
  public readonly statusCode: number;
  public readonly retryable: boolean;

  constructor(options: {
    code: AiProviderErrorCode;
    message: string;
    statusCode?: number;
    retryable?: boolean;
    cause?: unknown;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "AiProviderError";
    this.code = options.code;
    this.statusCode = options.statusCode ?? 503;
    this.retryable = options.retryable ?? false;
  }
}

export interface AiTextProvider {
  readonly providerName: string;
  resolveModel(tier: AiModelTier): string;
  generateText(request: AiGenerateRequest): Promise<AiGenerateResponse>;
  generateWithTools?(request: AiGenerateWithToolsRequest): Promise<AiGenerateWithToolsResponse>;
  streamText(request: AiGenerateRequest): AsyncGenerator<AiStreamChunk>;
}
