import { z } from "zod";
import { IsoDateTimeSchema, PaginationQuerySchema, UuidSchema } from "./common.schema.js";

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

export const AiChatRequestSchema = z.object({
  conversationId: UuidSchema.optional(),
  message: z.string().trim().min(1, "Message is required").max(8000),
  modelTier: AiModelTierSchema.default("fast"),
  stream: z.boolean().default(false),
  temperature: z.number().min(0).max(2).optional(),
  maxOutputTokens: z.number().int().min(64).max(8192).optional(),
});
export type AiChatRequest = z.infer<typeof AiChatRequestSchema>;

export const AiTokenUsageSchema = z.object({
  promptTokens: z.number().int().min(0),
  completionTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
});
export type AiTokenUsage = z.infer<typeof AiTokenUsageSchema>;

export const AiConversationDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  title: z.string(),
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
  createdAt: IsoDateTimeSchema,
});
export type AiChatResponseDto = z.infer<typeof AiChatResponseDtoSchema>;
