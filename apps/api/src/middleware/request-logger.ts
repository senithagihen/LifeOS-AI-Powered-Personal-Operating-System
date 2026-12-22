import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { Logger } from "pino";

const REQUEST_ID_HEADER = "x-request-id";
const MAX_REQUEST_ID_LENGTH = 64;

export function createRequestLoggerMiddleware(logger: Logger) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const incomingId = req.header(REQUEST_ID_HEADER);
    const requestId =
      incomingId && incomingId.trim().length > 0 && incomingId.length <= MAX_REQUEST_ID_LENGTH
        ? incomingId.trim()
        : crypto.randomUUID();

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
          userId: req.authContext?.userId,
        },
        "HTTP request completed",
      );
    });

    next();
  };
}
