import {
  AiChatRequestSchema,
  AiChatResponseDtoSchema,
  AiConversationDtoSchema,
  AiMessageDtoSchema,
  ConversationIdParamsSchema,
  ListConversationsQuerySchema,
} from "@lifeos/shared";
import { z } from "zod";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerAiOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("AiChatRequest", AiChatRequestSchema);
  registry.registerSchema("AiChatResponse", AiChatResponseDtoSchema);
  registry.registerSchema("AiConversation", AiConversationDtoSchema);
  registry.registerSchema("AiMessage", AiMessageDtoSchema);

  registry.registerEndpoint({
    method: "post",
    path: "/ai/chat",
    tags: ["AI Assistant"],
    summary: "Send a message to the LifeOS Gemini AI assistant (JSON or SSE stream)",
    bodySchema: AiChatRequestSchema,
    responses: {
      200: { description: "Generated AI assistant response", schema: AiChatResponseDtoSchema },
      429: { description: "Per-user AI rate limit exceeded" },
      503: { description: "AI provider unavailable or unconfigured" },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/conversations",
    tags: ["AI Assistant"],
    summary: "List authenticated user's AI conversations",
    querySchema: ListConversationsQuerySchema,
    responses: {
      200: { description: "Paginated conversation list", schema: z.array(AiConversationDtoSchema) },
    },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/ai/conversations/{conversationId}/messages",
    tags: ["AI Assistant"],
    summary: "List messages in an owned AI conversation",
    paramsSchema: ConversationIdParamsSchema,
    responses: {
      200: { description: "Ordered conversation messages", schema: z.array(AiMessageDtoSchema) },
    },
  });
}
