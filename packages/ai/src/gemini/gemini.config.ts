import { z } from "zod";

export const GeminiClientConfigSchema = z.object({
  apiKey: z.string().trim().min(1).optional(),
  fastModel: z.string().trim().min(1).default("gemini-2.5-flash"),
  reasoningModel: z.string().trim().min(1).default("gemini-2.5-pro"),
  timeoutMs: z.number().int().min(1000).max(120_000).default(25_000),
  maxRetries: z.number().int().min(0).max(5).default(2),
  retryBaseDelayMs: z.number().int().min(50).max(10_000).default(300),
  defaultTemperature: z.number().min(0).max(2).default(0.4),
  defaultMaxOutputTokens: z.number().int().min(64).max(8192).default(2048),
});

export type GeminiClientConfigInput = z.input<typeof GeminiClientConfigSchema>;
export type GeminiClientConfig = z.output<typeof GeminiClientConfigSchema>;
