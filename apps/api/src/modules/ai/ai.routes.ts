import {
  AiChatRequestSchema,
  AiContextPreviewRequestSchema,
  AiReindexNotesRequestSchema,
  ApprovalDecisionRequestSchema,
  ApprovalIdParamsSchema,
  ConversationIdParamsSchema,
  ListApprovalsQuerySchema,
  ListConversationsQuerySchema,
  ListToolCallsQuerySchema,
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
  router.get(
    "/approvals",
    validateRequest({ query: ListApprovalsQuerySchema }),
    controller.listApprovals,
  );
  router.get(
    "/approvals/:approvalId",
    validateRequest({ params: ApprovalIdParamsSchema }),
    controller.getApprovalById,
  );
  router.post(
    "/approvals/:approvalId/decision",
    validateRequest({ params: ApprovalIdParamsSchema, body: ApprovalDecisionRequestSchema }),
    controller.decideApproval,
  );
  router.get(
    "/tool-calls",
    validateRequest({ query: ListToolCallsQuerySchema }),
    controller.listToolCalls,
  );

  return router;
}
