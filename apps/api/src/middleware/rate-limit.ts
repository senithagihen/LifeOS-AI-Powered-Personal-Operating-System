import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { RateLimitError } from "../utils/errors.js";

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
}

export function createApiRateLimiter(options: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.maxRequests,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: (req) => req.path === "/health" || req.path === "/api/v1/health",
    handler: (_req, _res, next) => {
      next(new RateLimitError());
    },
  });
}
