import type {
  AiChatRequest,
  AiContextPreviewRequest,
  AiReindexNotesRequest,
  ApprovalDecisionRequest,
  ApprovalIdParams,
  ConversationIdParams,
  ListApprovalsQuery,
  ListConversationsQuery,
  ListToolCallsQuery,
  RunIdParams,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { AiService } from "./ai.service.js";

function writeSseFrame(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export class AiController {
  constructor(private readonly aiService: AiService) {}

  chat = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const controller = new AbortController();
    req.on("close", () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<AiChatRequest>(req);
      const requestId = req.requestId ?? "unknown";

      if (!body.stream) {
        const result = await this.aiService.chat(actor, body, requestId, controller.signal);
        sendSuccess(res, req, result, 200);
        return;
      }

      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      res.flushHeaders?.();

      try {
        const result = await this.aiService.streamChat(actor, body, requestId, {
          abortSignal: controller.signal,
          onStatus: (status) => {
            if (!res.writableEnded) {
              writeSseFrame(res, "status", { status });
            }
          },
          onDelta: (delta) => {
            if (!res.writableEnded) {
              writeSseFrame(res, "token", { delta });
            }
          },
          onApprovalProposed: (approval) => {
            if (!res.writableEnded) {
              writeSseFrame(res, "plan_proposed", approval);
            }
          },
        });

        if (!res.writableEnded) {
          writeSseFrame(res, "done", result);
          res.end();
        }
      } catch (streamError) {
        if (!res.writableEnded) {
          const message =
            streamError instanceof Error
              ? streamError.message
              : "AI assistant is temporarily unavailable";
          const code =
            streamError &&
            typeof streamError === "object" &&
            "code" in streamError &&
            typeof streamError.code === "string"
              ? streamError.code
              : "AI_UNAVAILABLE";
          writeSseFrame(res, "error", { code, message, requestId });
          res.end();
        }
      }
    } catch (error) {
      next(error);
    }
  };

  previewContext = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<AiContextPreviewRequest>(req);
      const preview = await this.aiService.previewContext(actor, body);
      sendSuccess(res, req, preview, 200);
    } catch (error) {
      next(error);
    }
  };

  reindexNotes = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<AiReindexNotesRequest>(req);
      const result = await this.aiService.reindexNotes(actor, body.noteIds);
      sendSuccess(res, req, result, 200);
    } catch (error) {
      next(error);
    }
  };

  listConversations = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListConversationsQuery>(req);
      const { items, total } = await this.aiService.listConversations(actor, query);
      sendSuccess(res, req, items, 200, {
        page: query.page,
        limit: query.limit,
        total,
      });
    } catch (error) {
      next(error);
    }
  };

  listMessages = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const params = getValidatedParams<ConversationIdParams>(req);
      const items = await this.aiService.listMessages(actor, params.conversationId);
      sendSuccess(res, req, items, 200);
    } catch (error) {
      next(error);
    }
  };

  listApprovals = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListApprovalsQuery>(req);
      const { items, total } = await this.aiService.listApprovals(actor, query);
      sendSuccess(res, req, items, 200, {
        page: query.page,
        limit: query.limit,
        total,
      });
    } catch (error) {
      next(error);
    }
  };

  getApprovalById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const params = getValidatedParams<ApprovalIdParams>(req);
      const approval = await this.aiService.getApprovalById(actor, params.approvalId);
      sendSuccess(res, req, approval, 200);
    } catch (error) {
      next(error);
    }
  };

  decideApproval = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const params = getValidatedParams<ApprovalIdParams>(req);
      const body = getValidatedBody<ApprovalDecisionRequest>(req);
      const requestId = req.requestId ?? "unknown";
      const updated = await this.aiService.decideApproval(
        actor,
        params.approvalId,
        body,
        requestId,
      );
      sendSuccess(res, req, updated, 200);
    } catch (error) {
      next(error);
    }
  };

  listToolCalls = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListToolCallsQuery>(req);
      const { items, total } = await this.aiService.listToolCalls(actor, query);
      sendSuccess(res, req, items, 200, {
        page: query.page,
        limit: query.limit,
        total,
      });
    } catch (error) {
      next(error);
    }
  };

  orchestrate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const controller = new AbortController();
    req.on("close", () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<AiChatRequest>(req);
      const requestId = req.requestId ?? "unknown";
      const result = await this.aiService.orchestrate(actor, body, requestId, controller.signal);
      sendSuccess(res, req, result, 200);
    } catch (error) {
      next(error);
    }
  };

  getRunDetail = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const params = getValidatedParams<RunIdParams>(req);
      const detail = await this.aiService.getRunDetail(actor, params.runId);
      sendSuccess(res, req, detail, 200);
    } catch (error) {
      next(error);
    }
  };

  getRunTrace = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const params = getValidatedParams<RunIdParams>(req);
      const trace = await this.aiService.getRunTrace(actor, params.runId);
      sendSuccess(res, req, trace, 200);
    } catch (error) {
      next(error);
    }
  };

  cancelRun = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const params = getValidatedParams<RunIdParams>(req);
      const detail = await this.aiService.cancelRun(actor, params.runId);
      sendSuccess(res, req, detail, 200);
    } catch (error) {
      next(error);
    }
  };
}
