import { z } from "zod";
import { AiTokenUsageSchema } from "./ai.schema.js";
import { IsoDateTimeSchema, UuidSchema } from "./common.schema.js";

export const AI_TRACE_SPAN_KINDS = [
  "AI_REQUEST",
  "CONTEXT_RETRIEVAL",
  "LLM_CALL",
  "AGENT_HANDOFF",
  "SPECIALIST_AGENT",
  "TOOL_CALL",
  "CONFLICT_RESOLUTION",
  "APPROVAL_GATE",
  "EVALUATION_CASE",
] as const;
export const AiTraceSpanKindSchema = z.enum(AI_TRACE_SPAN_KINDS);
export type AiTraceSpanKind = z.infer<typeof AiTraceSpanKindSchema>;

export const AI_TRACE_SPAN_STATUSES = [
  "OK",
  "ERROR",
  "TIMED_OUT",
  "BLOCKED",
  "CANCELLED",
  "AWAITING_APPROVAL",
] as const;
export const AiTraceSpanStatusSchema = z.enum(AI_TRACE_SPAN_STATUSES);
export type AiTraceSpanStatus = z.infer<typeof AiTraceSpanStatusSchema>;

export const AiTraceScalarValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type AiTraceScalarValue = z.infer<typeof AiTraceScalarValueSchema>;

export const AiTraceSpanDtoSchema = z.object({
  traceId: z.string().min(1).max(128),
  spanId: z.string().min(1).max(64),
  parentSpanId: z.string().min(1).max(64).nullable(),
  runId: z.string().min(1).max(128).nullable(),
  actorHash: z.string().min(1).max(64),
  kind: AiTraceSpanKindSchema,
  name: z.string().min(1).max(160),
  status: AiTraceSpanStatusSchema,
  startedAt: IsoDateTimeSchema,
  endedAt: IsoDateTimeSchema,
  durationMs: z.number().min(0),
  model: z.string().nullable(),
  usage: AiTokenUsageSchema.nullable(),
  estimatedCostUsd: z.number().min(0),
  attributes: z.record(z.string(), AiTraceScalarValueSchema),
});
export type AiTraceSpanDto = z.infer<typeof AiTraceSpanDtoSchema>;

export const AiRunTraceSummaryDtoSchema = z.object({
  traceId: z.string().min(1).max(128),
  runId: UuidSchema,
  actorHash: z.string().min(1).max(64),
  spanCount: z.number().int().min(0),
  handoffCount: z.number().int().min(0),
  toolCallCount: z.number().int().min(0),
  blockedCount: z.number().int().min(0),
  errorCount: z.number().int().min(0),
  totalDurationMs: z.number().min(0),
  totalUsage: AiTokenUsageSchema,
  totalEstimatedCostUsd: z.number().min(0),
  spans: z.array(AiTraceSpanDtoSchema),
});
export type AiRunTraceSummaryDto = z.infer<typeof AiRunTraceSummaryDtoSchema>;

export const EVAL_CASE_CATEGORIES = [
  "SIMPLE",
  "MULTI_STEP",
  "AMBIGUOUS",
  "MISSING_DATA",
  "UNAUTHORIZED",
  "PROMPT_INJECTION",
  "TOOL_FAILURE",
] as const;
export const EvalCaseCategorySchema = z.enum(EVAL_CASE_CATEGORIES);
export type EvalCaseCategory = z.infer<typeof EvalCaseCategorySchema>;

export const EvalCaseResultDtoSchema = z.object({
  caseId: z.string(),
  category: EvalCaseCategorySchema,
  description: z.string(),
  passed: z.boolean(),
  answerRelevance: z.number().min(0).max(1),
  factualAccuracy: z.number().min(0).max(1),
  contextRetrievalPrecision: z.number().min(0).max(1).nullable(),
  contextRetrievalRecall: z.number().min(0).max(1).nullable(),
  toolSelectionAccuracy: z.number().min(0).max(1).nullable(),
  toolArgumentValidity: z.number().min(0).max(1).nullable(),
  executionSucceeded: z.boolean(),
  agentTaskCompleted: z.boolean(),
  multiAgentCoordinationScore: z.number().min(0).max(1).nullable(),
  latencyMs: z.number().min(0),
  promptTokens: z.number().int().min(0),
  completionTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
  estimatedCostUsd: z.number().min(0),
  unexpectedFailure: z.boolean(),
  traceId: z.string(),
  spanCount: z.number().int().min(0),
  handoffCount: z.number().int().min(0),
  failureReason: z.string().nullable(),
});
export type EvalCaseResultDto = z.infer<typeof EvalCaseResultDtoSchema>;

export const EvalAggregateMetricsDtoSchema = z.object({
  totalCases: z.number().int().min(0),
  passedCases: z.number().int().min(0),
  answerRelevanceAvg: z.number().min(0).max(1),
  factualAccuracyAvg: z.number().min(0).max(1),
  contextRetrievalPrecisionAvg: z.number().min(0).max(1),
  contextRetrievalRecallAvg: z.number().min(0).max(1),
  contextRetrievalF1Avg: z.number().min(0).max(1),
  toolSelectionAccuracyAvg: z.number().min(0).max(1),
  toolArgumentValidityAvg: z.number().min(0).max(1),
  successfulExecutionRate: z.number().min(0).max(1),
  agentTaskCompletionRate: z.number().min(0).max(1),
  multiAgentCoordinationAvg: z.number().min(0).max(1),
  latencyAvgMs: z.number().min(0),
  latencyP50Ms: z.number().min(0),
  latencyP95Ms: z.number().min(0),
  latencyMaxMs: z.number().min(0),
  totalPromptTokens: z.number().int().min(0),
  totalCompletionTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
  avgTokensPerRequest: z.number().min(0),
  totalEstimatedCostUsd: z.number().min(0),
  avgEstimatedCostUsd: z.number().min(0),
  unexpectedFailureRate: z.number().min(0).max(1),
});
export type EvalAggregateMetricsDto = z.infer<typeof EvalAggregateMetricsDtoSchema>;

export const AiEvaluationRunReportDtoSchema = z.object({
  frameworkVersion: z.string(),
  executedAt: IsoDateTimeSchema,
  providerMode: z.enum(["SCRIPTED_DETERMINISTIC_ADAPTER", "LIVE_GEMINI"]),
  pricingAssumptionNote: z.string(),
  overall: EvalAggregateMetricsDtoSchema,
  byCategory: z.record(EvalCaseCategorySchema, EvalAggregateMetricsDtoSchema),
  cases: z.array(EvalCaseResultDtoSchema),
});
export type AiEvaluationRunReportDto = z.infer<typeof AiEvaluationRunReportDtoSchema>;
