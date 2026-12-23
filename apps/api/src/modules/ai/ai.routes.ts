import {
  AiChatRequestSchema,
  AiContextPreviewRequestSchema,
  AiReindexNotesRequestSchema,
  ConversationIdParamsSchema,
  ListConversationsQuerySchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { AiController } from "./ai.controller.js";

export function createAiRouter(
  controller: AiController,
  requireAuth: RequestHandler[],
  aiRateLimiter: RequestHandler,
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.post(
    "/chat",
    aiRateLimiter,
    validateRequest({ body: AiChatRequestSchema }),
    controller.chat,
  );
  router.post(
    "/context/preview",
    aiRateLimiter,
    validateRequest({ body: AiContextPreviewRequestSchema }),
    controller.previewContext,
  );
  router.post(
    "/notes/reindex",
    aiRateLimiter,
    validateRequest({ body: AiReindexNotesRequestSchema }),
    controller.reindexNotes,
  );
  router.get(
    "/conversations",
    validateRequest({ query: ListConversationsQuerySchema }),
    controller.listConversations,
  );
  router.get(
    "/conversations/:conversationId/messages",
    validateRequest({ params: ConversationIdParamsSchema }),
    controller.listMessages,
  );

  return router;
}
