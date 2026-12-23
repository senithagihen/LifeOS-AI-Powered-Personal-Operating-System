import { z } from "zod";
import { IsoDateSchema, IsoDateTimeSchema, UuidSchema } from "./common.schema.js";
import {
  ApprovalRequestDtoSchema,
  LifeOsToolNameSchema,
  ToolApprovalTierSchema,
  ToolCallRecordDtoSchema,
} from "./tools.schema.js";

export const LIFEOS_AGENT_NAMES = [
  "ORCHESTRATOR",
  "TASK",
  "PLANNING",
  "GOAL",
  "CALENDAR",
  "KNOWLEDGE",
  "REVIEW",
] as const;
export const LifeOsAgentNameSchema = z.enum(LIFEOS_AGENT_NAMES);
export type LifeOsAgentName = z.infer<typeof LifeOsAgentNameSchema>;

export const AGENT_RUN_STATUSES = [
  "RUNNING",
  "AWAITING_APPROVAL",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;
export const AgentRunStatusSchema = z.enum(AGENT_RUN_STATUSES);
export type AgentRunStatus = z.infer<typeof AgentRunStatusSchema>;

export const AGENT_EXECUTION_STATUSES = ["RUNNING", "COMPLETED", "FAILED", "TIMED_OUT"] as const;
export const AgentExecutionStatusSchema = z.enum(AGENT_EXECUTION_STATUSES);
export type AgentExecutionStatus = z.infer<typeof AgentExecutionStatusSchema>;

export const TASK_COMPLEXITIES = ["SIMPLE", "SINGLE_DOMAIN", "MULTI_AGENT"] as const;
export const TaskComplexitySchema = z.enum(TASK_COMPLEXITIES);
export type TaskComplexity = z.infer<typeof TaskComplexitySchema>;

export const ORCHESTRATION_MODES = ["auto", "direct", "multi_agent"] as const;
export const OrchestrationModeSchema = z.enum(ORCHESTRATION_MODES);
export type OrchestrationMode = z.infer<typeof OrchestrationModeSchema>;

export const ExecutionPlanStepSchema = z.object({
  stepOrder: z.number().int().min(1).max(10),
  agentName: LifeOsAgentNameSchema,
  phase: z.enum(["PARALLEL_GATHER", "SYNTHESIS"]),
  taskBrief: z.string().min(1).max(500),
  timeoutMs: z.number().int().min(500).max(30_000),
  allowedTools: z.array(LifeOsToolNameSchema),
});
export type ExecutionPlanStep = z.infer<typeof ExecutionPlanStepSchema>;

export const ExecutionPlanDtoSchema = z.object({
  complexity: TaskComplexitySchema,
  primaryIntent: z.string(),
  requiresClarification: z.boolean(),
  clarifyingQuestions: z.array(z.string()),
  tokenBudget: z.number().int().min(500).max(16_000),
  maxSteps: z.number().int().min(1).max(6),
  steps: z.array(ExecutionPlanStepSchema),
});
export type ExecutionPlanDto = z.infer<typeof ExecutionPlanDtoSchema>;

export const SpecialistInputSchema = z
  .object({
    agentName: LifeOsAgentNameSchema,
    taskBrief: z.string().trim().min(1).max(1000),
    userTimezone: z.string().trim().min(1).max(80),
    localDate: IsoDateSchema,
    planningWindowStart: IsoDateTimeSchema,
    planningWindowEnd: IsoDateTimeSchema,
    maxItems: z.number().int().min(1).max(25).default(10),
    constraints: z.array(z.string().max(240)).max(10).default([]),
    upstreamFindings: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type SpecialistInput = z.infer<typeof SpecialistInputSchema>;

export const SpecialistProposedActionSchema = z.object({
  toolName: LifeOsToolNameSchema,
  approvalTier: ToolApprovalTierSchema,
  rationale: z.string().min(1).max(300),
  arguments: z.record(z.string(), z.unknown()),
  idempotencyKey: z.string().min(8).max(128).optional(),
});
export type SpecialistProposedAction = z.infer<typeof SpecialistProposedActionSchema>;

export const SpecialistConflictSchema = z.object({
  kind: z.enum(["CALENDAR_OVERLAP", "DUPLICATE_ACTION", "CAPACITY_OVERLOAD", "PERMISSION_DENIED"]),
  description: z.string(),
  resolvedBy: z.string().optional(),
  affectedTool: z.string().optional(),
});
export type SpecialistConflict = z.infer<typeof SpecialistConflictSchema>;

export const SpecialistOutputSchema = z.object({
  agentName: LifeOsAgentNameSchema,
  status: z.enum(["COMPLETED", "PARTIAL", "FAILED", "TIMED_OUT"]),
  summary: z.string(),
  insights: z.array(z.string()),
  proposedActions: z.array(SpecialistProposedActionSchema),
  conflicts: z.array(SpecialistConflictSchema),
  warnings: z.array(z.string()),
  handoffHints: z.array(z.string()),
  data: z.record(z.string(), z.unknown()),
});
export type SpecialistOutput = z.infer<typeof SpecialistOutputSchema>;

export const AgentExecutionRecordDtoSchema = z.object({
  id: UuidSchema,
  agentRunId: UuidSchema,
  agentName: LifeOsAgentNameSchema,
  stepOrder: z.number().int().min(1),
  taskBrief: z.string(),
  status: AgentExecutionStatusSchema,
  modelName: z.string(),
  promptTokens: z.number().int().min(0),
  completionTokens: z.number().int().min(0),
  durationMs: z.number().int().nullable(),
  errorMessage: z.string().nullable(),
  outputSummary: z.record(z.string(), z.unknown()).nullable(),
  startedAt: IsoDateTimeSchema,
  completedAt: IsoDateTimeSchema.nullable(),
});
export type AgentExecutionRecordDto = z.infer<typeof AgentExecutionRecordDtoSchema>;

export const AgentRunSummaryDtoSchema = z.object({
  id: UuidSchema,
  conversationId: UuidSchema,
  status: AgentRunStatusSchema,
  intentSummary: z.string().nullable(),
  modelName: z.string(),
  totalPromptTokens: z.number().int().min(0),
  totalCompletionTokens: z.number().int().min(0),
  durationMs: z.number().int().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  startedAt: IsoDateTimeSchema,
  completedAt: IsoDateTimeSchema.nullable(),
});
export type AgentRunSummaryDto = z.infer<typeof AgentRunSummaryDtoSchema>;

export const AgentRunDetailDtoSchema = z.object({
  run: AgentRunSummaryDtoSchema,
  agentExecutions: z.array(AgentExecutionRecordDtoSchema),
  toolCalls: z.array(ToolCallRecordDtoSchema),
  approvalRequest: ApprovalRequestDtoSchema.nullable(),
});
export type AgentRunDetailDto = z.infer<typeof AgentRunDetailDtoSchema>;

export const RunIdParamsSchema = z.object({
  runId: UuidSchema,
});
export type RunIdParams = z.infer<typeof RunIdParamsSchema>;

export const PartialAgentFailureDtoSchema = z.object({
  agentName: LifeOsAgentNameSchema,
  status: z.enum(["FAILED", "TIMED_OUT"]),
  message: z.string(),
});
export type PartialAgentFailureDto = z.infer<typeof PartialAgentFailureDtoSchema>;
