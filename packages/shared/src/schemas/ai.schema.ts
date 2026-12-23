import { z } from "zod";
import {
  AgentExecutionRecordDtoSchema,
  ExecutionPlanDtoSchema,
  OrchestrationModeSchema,
  PartialAgentFailureDtoSchema,
} from "./agents.schema.js";
import { IsoDateTimeSchema, PaginationQuerySchema, UuidSchema } from "./common.schema.js";
import {
  ApprovalRequestDtoSchema,
  ToolCallRecordDtoSchema,
  ToolDomainSchema,
} from "./tools.schema.js";

export const AI_MODEL_TIERS = ["fast", "reasoning"] as const;
export const AiModelTierSchema = z.enum(AI_MODEL_TIERS);
export type AiModelTier = z.infer<typeof AiModelTierSchema>;

export const AI_MESSAGE_ROLES = ["USER", "ASSISTANT", "SYSTEM"] as const;
export const AiMessageRoleSchema = z.enum(AI_MESSAGE_ROLES);
export type AiMessageRole = z.infer<typeof AiMessageRoleSchema>;

export const ConversationIdParamsSchema = z.object({
  conversationId: UuidSchema,
});
export type ConversationIdParams = z.infer<typeof ConversationIdParamsSchema>;

export const ListConversationsQuerySchema = PaginationQuerySchema;
export type ListConversationsQuery = z.infer<typeof ListConversationsQuerySchema>;

export const AiContextFiltersSchema = z.object({
  noteFolder: z.string().trim().min(1).max(120).optional(),
  noteTags: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  includeArchivedNotes: z.boolean().default(false),
  includeCompletedTasks: z.boolean().default(false),
  maxContextTokens: z.number().int().min(400).max(8000).default(3200),
});
export type AiContextFilters = z.infer<typeof AiContextFiltersSchema>;

export const AiChatRequestSchema = z.object({
  conversationId: UuidSchema.optional(),
  message: z.string().trim().min(1, "Message is required").max(8000),
  modelTier: AiModelTierSchema.default("fast"),
  stream: z.boolean().default(false),
  temperature: z.number().min(0).max(2).optional(),
  maxOutputTokens: z.number().int().min(64).max(8192).optional(),
  contextFilters: AiContextFiltersSchema.optional(),
  enableTools: z.boolean().default(true),
  allowedToolDomains: z.array(ToolDomainSchema).max(6).optional(),
  orchestrationMode: OrchestrationModeSchema.default("auto"),
});
export type AiChatRequest = z.infer<typeof AiChatRequestSchema>;

export const AiTokenUsageSchema = z.object({
  promptTokens: z.number().int().min(0),
  completionTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
});
export type AiTokenUsage = z.infer<typeof AiTokenUsageSchema>;

export const AiContextTelemetrySchema = z.object({
  estimatedContextTokens: z.number().int().min(0),
  budgetTokens: z.number().int().min(0),
  includedTasks: z.number().int().min(0),
  includedEvents: z.number().int().min(0),
  includedGoals: z.number().int().min(0),
  includedHabits: z.number().int().min(0),
  includedNoteChunks: z.number().int().min(0),
  truncatedDomains: z.array(z.string()),
  summarizedHistoryTurns: z.number().int().min(0),
});
export type AiContextTelemetry = z.infer<typeof AiContextTelemetrySchema>;

export const AiConversationDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  title: z.string(),
  summary: z.string().nullable().optional(),
  isArchived: z.boolean(),
  lastMessageAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type AiConversationDto = z.infer<typeof AiConversationDtoSchema>;

export const AiMessageDtoSchema = z.object({
  id: UuidSchema,
  conversationId: UuidSchema,
  role: AiMessageRoleSchema,
  content: z.string(),
  createdAt: IsoDateTimeSchema,
});
export type AiMessageDto = z.infer<typeof AiMessageDtoSchema>;

export const AiChatResponseDtoSchema = z.object({
  conversationId: UuidSchema,
  userMessageId: UuidSchema,
  assistantMessageId: UuidSchema,
  runId: UuidSchema,
  model: z.string(),
  content: z.string(),
  usage: AiTokenUsageSchema,
  contextTelemetry: AiContextTelemetrySchema.optional(),
  toolExecutions: z.array(ToolCallRecordDtoSchema).optional(),
  pendingApproval: ApprovalRequestDtoSchema.nullable().optional(),
  executionPlan: ExecutionPlanDtoSchema.optional(),
  agentExecutions: z.array(AgentExecutionRecordDtoSchema).optional(),
  clarifyingQuestions: z.array(z.string()).optional(),
  partialFailures: z.array(PartialAgentFailureDtoSchema).optional(),
  createdAt: IsoDateTimeSchema,
});
export type AiChatResponseDto = z.infer<typeof AiChatResponseDtoSchema>;

export const AiContextPreviewRequestSchema = z.object({
  query: z.string().trim().min(1).max(2000),
  filters: AiContextFiltersSchema.optional(),
});
export type AiContextPreviewRequest = z.infer<typeof AiContextPreviewRequestSchema>;

export const AiContextPreviewDtoSchema = z.object({
  telemetry: AiContextTelemetrySchema,
  retrievedNotes: z.array(
    z.object({
      noteId: UuidSchema,
      title: z.string(),
      chunkIndex: z.number().int(),
      headingPath: z.string().nullable(),
      score: z.number(),
    }),
  ),
});
export type AiContextPreviewDto = z.infer<typeof AiContextPreviewDtoSchema>;

export const AiReindexNotesRequestSchema = z.object({
  noteIds: z.array(UuidSchema).max(50).optional(),
});
export type AiReindexNotesRequest = z.infer<typeof AiReindexNotesRequestSchema>;

export const AiReindexNotesDtoSchema = z.object({
  indexedNotes: z.number().int().min(0),
  totalChunks: z.number().int().min(0),
});
export type AiReindexNotesDto = z.infer<typeof AiReindexNotesDtoSchema>;
