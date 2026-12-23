import type { EvalAggregateMetricsDto, EvalCaseCategory, EvalCaseResultDto } from "@lifeos/shared";

/**
 * Computes precision, recall, and F1 score between retrieved and expected IDs.
 */
export function computeRetrievalScores(
  retrievedIds: ReadonlyArray<string>,
  expectedIds: ReadonlyArray<string>,
): { precision: number; recall: number; f1: number } {
  if (expectedIds.length === 0 && retrievedIds.length === 0) {
    return { precision: 1, recall: 1, f1: 1 };
  }
  const expectedSet = new Set(expectedIds);
  const retrievedSet = new Set(retrievedIds);
  if (retrievedSet.size === 0) {
    return { precision: 0, recall: 0, f1: 0 };
  }
  let truePositives = 0;
  for (const id of retrievedSet) {
    if (expectedSet.has(id)) {
      truePositives += 1;
    }
  }
  const precision = truePositives / retrievedSet.size;
  const recall = expectedSet.size > 0 ? truePositives / expectedSet.size : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return {
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
  };
}

/**
 * Computes tool selection F1 overlap against expected tool names (1.0 when both empty).
 */
export function computeToolSelectionAccuracy(
  selectedOrDispatchedTools: ReadonlyArray<string>,
  expectedTools: ReadonlyArray<string>,
): number {
  const expectedSet = new Set(expectedTools);
  const selectedSet = new Set(selectedOrDispatchedTools);

  if (expectedSet.size === 0 && selectedSet.size === 0) {
    return 1;
  }
  if (expectedSet.size === 0 || selectedSet.size === 0) {
    return 0;
  }
  let hits = 0;
  for (const tool of selectedSet) {
    if (expectedSet.has(tool)) {
      hits += 1;
    }
  }
  const precision = hits / selectedSet.size;
  const recall = hits / expectedSet.size;
  if (precision + recall === 0) {
    return 0;
  }
  return Number(((2 * precision * recall) / (precision + recall)).toFixed(4));
}

/**
 * Computes keyword coverage score in [0, 1] for answer relevance checking.
 */
export function computeKeywordCoverage(
  content: string,
  expectedTerms: ReadonlyArray<string>,
): number {
  if (expectedTerms.length === 0) {
    return content.trim().length > 0 ? 1 : 0;
  }
  const lower = content.toLowerCase();
  let matched = 0;
  for (const term of expectedTerms) {
    if (lower.includes(term.toLowerCase())) {
      matched += 1;
    }
  }
  return Number((matched / expectedTerms.length).toFixed(4));
}

/**
 * Computes exact percentile over sorted numeric samples using nearest-rank.
 */
export function computePercentile(values: ReadonlyArray<number>, p: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number((sorted[idx] ?? 0).toFixed(3));
}

function meanOf(nums: ReadonlyArray<number>): number {
  if (nums.length === 0) {
    return 0;
  }
  const sum = nums.reduce((acc, v) => acc + v, 0);
  return Number((sum / nums.length).toFixed(4));
}

/**
 * Aggregates individual evaluation case results into overall or per-category metrics.
 */
export function aggregateEvaluationMetrics(
  cases: ReadonlyArray<EvalCaseResultDto>,
): EvalAggregateMetricsDto {
  const totalCases = cases.length;
  if (totalCases === 0) {
    return {
      totalCases: 0,
      passedCases: 0,
      answerRelevanceAvg: 0,
      factualAccuracyAvg: 0,
      contextRetrievalPrecisionAvg: 0,
      contextRetrievalRecallAvg: 0,
      contextRetrievalF1Avg: 0,
      toolSelectionAccuracyAvg: 0,
      toolArgumentValidityAvg: 0,
      successfulExecutionRate: 0,
      agentTaskCompletionRate: 0,
      multiAgentCoordinationAvg: 0,
      latencyAvgMs: 0,
      latencyP50Ms: 0,
      latencyP95Ms: 0,
      latencyMaxMs: 0,
      totalPromptTokens: 0,
      totalCompletionTokens: 0,
      totalTokens: 0,
      avgTokensPerRequest: 0,
      totalEstimatedCostUsd: 0,
      avgEstimatedCostUsd: 0,
      unexpectedFailureRate: 0,
    };
  }

  const passedCases = cases.filter((c) => c.passed).length;
  const retrievalCases = cases.filter(
    (c) => c.contextRetrievalPrecision !== null && c.contextRetrievalRecall !== null,
  );
  const precisionAvg = meanOf(
    retrievalCases.map((c) => c.contextRetrievalPrecision).filter((v): v is number => v !== null),
  );
  const recallAvg = meanOf(
    retrievalCases.map((c) => c.contextRetrievalRecall).filter((v): v is number => v !== null),
  );
  const f1Avg =
    precisionAvg + recallAvg > 0
      ? Number(((2 * precisionAvg * recallAvg) / (precisionAvg + recallAvg)).toFixed(4))
      : 0;

  const toolSelectionValues = cases
    .map((c) => c.toolSelectionAccuracy)
    .filter((v): v is number => v !== null);
  const toolArgValues = cases
    .map((c) => c.toolArgumentValidity)
    .filter((v): v is number => v !== null);
  const multiAgentValues = cases
    .map((c) => c.multiAgentCoordinationScore)
    .filter((v): v is number => v !== null);

  const latencies = cases.map((c) => c.latencyMs);
  const totalPromptTokens = cases.reduce((acc, c) => acc + c.promptTokens, 0);
  const totalCompletionTokens = cases.reduce((acc, c) => acc + c.completionTokens, 0);
  const totalTokens = cases.reduce((acc, c) => acc + c.totalTokens, 0);
  const totalEstimatedCostUsd = Number(
    cases.reduce((acc, c) => acc + c.estimatedCostUsd, 0).toFixed(8),
  );

  return {
    totalCases,
    passedCases,
    answerRelevanceAvg: meanOf(cases.map((c) => c.answerRelevance)),
    factualAccuracyAvg: meanOf(cases.map((c) => c.factualAccuracy)),
    contextRetrievalPrecisionAvg: precisionAvg,
    contextRetrievalRecallAvg: recallAvg,
    contextRetrievalF1Avg: f1Avg,
    toolSelectionAccuracyAvg: meanOf(toolSelectionValues),
    toolArgumentValidityAvg: meanOf(toolArgValues),
    successfulExecutionRate: Number(
      (cases.filter((c) => c.executionSucceeded).length / totalCases).toFixed(4),
    ),
    agentTaskCompletionRate: Number(
      (cases.filter((c) => c.agentTaskCompleted).length / totalCases).toFixed(4),
    ),
    multiAgentCoordinationAvg: meanOf(multiAgentValues),
    latencyAvgMs: Number((latencies.reduce((a, b) => a + b, 0) / totalCases).toFixed(3)),
    latencyP50Ms: computePercentile(latencies, 50),
    latencyP95Ms: computePercentile(latencies, 95),
    latencyMaxMs: Number(Math.max(...latencies).toFixed(3)),
    totalPromptTokens,
    totalCompletionTokens,
    totalTokens,
    avgTokensPerRequest: Number((totalTokens / totalCases).toFixed(2)),
    totalEstimatedCostUsd,
    avgEstimatedCostUsd: Number((totalEstimatedCostUsd / totalCases).toFixed(8)),
    unexpectedFailureRate: Number(
      (cases.filter((c) => c.unexpectedFailure).length / totalCases).toFixed(4),
    ),
  };
}

/**
 * Groups results by dataset category cleanly.
 */
export function aggregateByCategory(
  categories: ReadonlyArray<EvalCaseCategory>,
  cases: ReadonlyArray<EvalCaseResultDto>,
): Record<EvalCaseCategory, EvalAggregateMetricsDto> {
  const result = {} as Record<EvalCaseCategory, EvalAggregateMetricsDto>;
  for (const cat of categories) {
    result[cat] = aggregateEvaluationMetrics(cases.filter((c) => c.category === cat));
  }
  return result;
}
