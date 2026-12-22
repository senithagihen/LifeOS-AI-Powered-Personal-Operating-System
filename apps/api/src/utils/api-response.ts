import type { ApiErrorDetail } from "@lifeos/shared";
import type { Request, Response } from "express";
import type { ApiErrorResponse, ApiSuccessResponse, PaginationMeta } from "../types/api.types.js";

export function sendSuccess<T>(
  res: Response,
  req: Request,
  data: T,
  statusCode = 200,
  pagination?: PaginationMeta,
): Response<ApiSuccessResponse<T>> {
  const payload: ApiSuccessResponse<T> = {
    data,
    meta: {
      requestId: req.requestId ?? "unknown",
      timestamp: new Date().toISOString(),
      ...(pagination ? { pagination } : {}),
    },
  };

  return res.status(statusCode).json(payload);
}

export function sendNoContent(res: Response): Response {
  return res.status(204).send();
}

export function buildErrorEnvelope(params: {
  code: string;
  message: string;
  requestId?: string;
  details?: ApiErrorDetail[];
}): ApiErrorResponse {
  return {
    error: {
      code: params.code,
      message: params.message,
      ...(params.requestId ? { requestId: params.requestId } : {}),
      ...(params.details && params.details.length > 0 ? { details: params.details } : {}),
    },
  };
}
