import crypto from "node:crypto";
import { hashActorId } from "@lifeos/ai";
import type { NextFunction, Request, Response } from "express";
import type { Logger } from "pino";

const REQUEST_ID_HEADER = "x-request-id";
const SAFE_REQUEST_ID_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

export function createRequestLoggerMiddleware(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const incomingId = req.header(REQUEST_ID_HEADER)?.trim();
    const requestId =
      incomingId && SAFE_REQUEST_ID_REGEX.test(incomingId) ? incomingId : crypto.randomUUID();

    req.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    const startTime = process.hrtime.bigint();

    res.on("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
      logger.info(
        {
          requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Number(durationMs.toFixed(2)),
          actorHash: req.authContext?.userId ? hashActorId(req.authContext.userId) : undefined,
        },
        "HTTP request completed",
      );
    });

    next();
  };
}
