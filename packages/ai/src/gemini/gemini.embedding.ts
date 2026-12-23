import { GoogleGenAI, type EmbedContentParameters, type EmbedContentResponse } from "@google/genai";
import { z } from "zod";
import { AiProviderError, type AiEmbeddingProvider } from "../provider.types.js";

export const GeminiEmbeddingConfigSchema = z.object({
  apiKey: z.string().trim().min(1).optional(),
  model: z.string().trim().min(1).default("text-embedding-004"),
  dimensions: z.number().int().min(64).max(3072).default(768),
  timeoutMs: z.number().int().min(1000).max(60_000).default(15_000),
  maxBatchSize: z.number().int().min(1).max(100).default(20),
});

export type GeminiEmbeddingConfigInput = z.input<typeof GeminiEmbeddingConfigSchema>;
export type GeminiEmbeddingConfig = z.output<typeof GeminiEmbeddingConfigSchema>;

export interface GeminiEmbeddingsModelsPort {
  embedContent(params: EmbedContentParameters): Promise<EmbedContentResponse>;
}

export class GeminiEmbeddingProvider implements AiEmbeddingProvider {
  public readonly providerName = "google-gemini-embeddings";
  public readonly embeddingModel: string;
  public readonly dimensions: number;
  private readonly config: GeminiEmbeddingConfig;
  private readonly modelsClient?: GeminiEmbeddingsModelsPort;

  constructor(
    configInput: GeminiEmbeddingConfigInput,
    deps: { modelsClient?: GeminiEmbeddingsModelsPort } = {},
  ) {
    this.config = GeminiEmbeddingConfigSchema.parse(configInput);
    this.embeddingModel = this.config.model;
    this.dimensions = this.config.dimensions;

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

  isConfigured(): boolean {
    return Boolean(this.modelsClient);
  }

  async embedQuery(text: string, abortSignal?: AbortSignal): Promise<number[]> {
    const [vector] = await this.embedTexts([text], abortSignal);
    if (!vector) {
      throw new AiProviderError({
        code: "AI_EMPTY_RESPONSE",
        message: "Embedding response returned empty vector",
        statusCode: 503,
      });
    }
    return vector;
  }

  async embedTexts(texts: string[], abortSignal?: AbortSignal): Promise<number[][]> {
    if (texts.length === 0) return [];
    if (!this.modelsClient) {
      throw new AiProviderError({
        code: "AI_NOT_CONFIGURED",
        message: "Gemini API key is not configured for embeddings",
        statusCode: 503,
        retryable: false,
      });
    }

    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += this.config.maxBatchSize) {
      const batch = texts.slice(i, i + this.config.maxBatchSize);
      try {
        const res = await this.modelsClient.embedContent({
          model: this.config.model,
          contents: batch,
          config: {
            outputDimensionality: this.config.dimensions,
            abortSignal,
            httpOptions: { timeout: this.config.timeoutMs },
          },
        });

        const embeddings = res.embeddings ?? [];
        if (embeddings.length !== batch.length) {
          throw new AiProviderError({
            code: "AI_EMPTY_RESPONSE",
            message: "Embedding response count did not match batch length",
            statusCode: 503,
          });
        }

        for (const item of embeddings) {
          vectors.push(item.values ?? []);
        }
      } catch (error) {
        if (error instanceof AiProviderError) throw error;
        throw new AiProviderError({
          code: "AI_UPSTREAM_ERROR",
          message: "Failed to generate text embeddings via Gemini",
          statusCode: 503,
          retryable: true,
          cause: error,
        });
      }
    }

    return vectors;
  }
}

export function createGeminiEmbeddingProvider(
  configInput: GeminiEmbeddingConfigInput,
  deps?: { modelsClient?: GeminiEmbeddingsModelsPort },
): AiEmbeddingProvider {
  return new GeminiEmbeddingProvider(configInput, deps);
}
