import type { AiTokenUsage } from "@lifeos/shared";

/**
 * Standard per-1M-token USD pricing table used for cost estimation telemetry.
 * Estimates are analytical approximations; billing reconciliation comes from cloud invoices.
 */
export interface ModelPricingRate {
  inputUsdPer1MTokens: number;
  outputUsdPer1MTokens: number;
}

export const GEMINI_PRICING_PER_1M_TOKENS: Readonly<Record<string, ModelPricingRate>> = {
  "gemini-2.5-flash": {
    inputUsdPer1MTokens: 0.3,
    outputUsdPer1MTokens: 2.5,
  },
  "gemini-2.5-flash-lite": {
    inputUsdPer1MTokens: 0.1,
    outputUsdPer1MTokens: 0.4,
  },
  "gemini-2.5-pro": {
    inputUsdPer1MTokens: 1.25,
    outputUsdPer1MTokens: 10.0,
  },
  "gemini-embedding-001": {
    inputUsdPer1MTokens: 0.15,
    outputUsdPer1MTokens: 0.0,
  },
  "deterministic-specialist-v1": {
    inputUsdPer1MTokens: 0.0,
    outputUsdPer1MTokens: 0.0,
  },
};

const DEFAULT_FALLBACK_RATE: ModelPricingRate = {
  inputUsdPer1MTokens: 0.3,
  outputUsdPer1MTokens: 2.5,
};

/**
 * Resolves the pricing rate for a Gemini or LifeOS specialist model name.
 */
export function getModelPricingRate(model: string | null | undefined): ModelPricingRate {
  if (!model) {
    return DEFAULT_FALLBACK_RATE;
  }
  const normalized = model.trim().toLowerCase();
  const exact = GEMINI_PRICING_PER_1M_TOKENS[normalized];
  if (exact) {
    return exact;
  }
  if (normalized.includes("pro")) {
    return GEMINI_PRICING_PER_1M_TOKENS["gemini-2.5-pro"] ?? DEFAULT_FALLBACK_RATE;
  }
  if (normalized.includes("flash-lite")) {
    return GEMINI_PRICING_PER_1M_TOKENS["gemini-2.5-flash-lite"] ?? DEFAULT_FALLBACK_RATE;
  }
  if (normalized.includes("embedding")) {
    return GEMINI_PRICING_PER_1M_TOKENS["gemini-embedding-001"] ?? DEFAULT_FALLBACK_RATE;
  }
  if (normalized.includes("deterministic")) {
    return { inputUsdPer1MTokens: 0, outputUsdPer1MTokens: 0 };
  }
  return DEFAULT_FALLBACK_RATE;
}

/**
 * Computes estimated USD cost rounded to 8 decimal places from token counts.
 */
export function estimateModelCostUsd(
  model: string | null | undefined,
  usage: Pick<AiTokenUsage, "promptTokens" | "completionTokens"> | null | undefined,
): number {
  if (!usage) {
    return 0;
  }
  const rate = getModelPricingRate(model);
  const inputCost = (Math.max(0, usage.promptTokens) / 1_000_000) * rate.inputUsdPer1MTokens;
  const outputCost = (Math.max(0, usage.completionTokens) / 1_000_000) * rate.outputUsdPer1MTokens;
  return Number((inputCost + outputCost).toFixed(8));
}

/**
 * Aggregates token usage records into totals.
 */
export function aggregateTokenUsage(usages: ReadonlyArray<AiTokenUsage>): AiTokenUsage {
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  for (const u of usages) {
    promptTokens += Math.max(0, u.promptTokens);
    completionTokens += Math.max(0, u.completionTokens);
    totalTokens += Math.max(0, u.totalTokens);
  }
  return { promptTokens, completionTokens, totalTokens };
}
