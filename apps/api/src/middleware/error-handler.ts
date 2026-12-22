import type { ApiErrorDetail } from "@lifeos/shared";
import type { ErrorRequestHandler, NextFunction, Request, Response } from "express";
import type { Logger } from "pino";
import { ZodError } from "zod";
import { buildErrorEnvelope } from "../utils/api-response.js";
import { AppError, NotFoundError, isPrismaKnownRequestError } from "../utils/errors.js";

function mapZodIssues(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
    code: issue.code,
  }));
}

function isMalformedJsonError(error: unknown): boolean {
  if (!(error instanceof SyntaxError)) {
    return false;
  }
  const candidate = error as SyntaxError & { status?: number; type?: string };
  return candidate.status === 400 || candidate.type === "entity.parse.failed";
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route ${req.method} ${req.originalUrl} not found`));
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, req: Request, res: Response, _next: NextFunction): void => {
    const requestId = req.requestId ?? "unknown";

    if (err instanceof AppError) {
      if (err.statusCode >= 500 || !err.isOperational) {
        logger.error({ err, requestId, code: err.code }, err.message);
      } else {
        logger.warn({ requestId, code: err.code, statusCode: err.statusCode }, err.message);
      }

      res.status(err.statusCode).json(
        buildErrorEnvelope({
          code: err.code,
          message: err.message,
          requestId,
          details: err.details,
        }),
      );
      return;
    }

    if (err instanceof ZodError) {
      const details = mapZodIssues(err);
      logger.warn({ requestId, code: "VALIDATION_ERROR", details }, "Zod validation error");
      res.status(400).json(
        buildErrorEnvelope({
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          requestId,
          details,
        }),
      );
      return;
    }

    if (isMalformedJsonError(err)) {
      logger.warn({ requestId, code: "INVALID_JSON" }, "Malformed JSON request body");
      res.status(400).json(
        buildErrorEnvelope({
          code: "INVALID_JSON",
          message: "Malformed JSON payload",
          requestId,
        }),
      );
      return;
    }

    if (isPrismaKnownRequestError(err)) {
      if (err.code === "P2002") {
        logger.warn({ requestId, prismaCode: err.code }, "Prisma unique constraint violation");
        res.status(409).json(
          buildErrorEnvelope({
            code: "CONFLICT",
            message: "A record with the same unique identifier already exists",
            requestId,
          }),
        );
        return;
      }

      if (err.code === "P2025") {
        logger.warn({ requestId, prismaCode: err.code }, "Prisma record not found");
        res.status(404).json(
          buildErrorEnvelope({
            code: "NOT_FOUND",
            message: "Requested resource was not found",
            requestId,
          }),
        );
        return;
      }
    }

    logger.error({ err, requestId }, "Unhandled internal server error");
    res.status(500).json(
      buildErrorEnvelope({
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred",
        requestId,
      }),
    );
  };
}
