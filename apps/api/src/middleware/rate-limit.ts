import type { RequestHandler } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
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

export function createAiRateLimiter(options: RateLimitOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.maxRequests,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req) => req.authContext?.userId ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
    handler: (_req, _res, next) => {
      next(new RateLimitError("AI request rate limit exceeded, please try again shortly"));
    },
  });
}
