import cors, { type CorsOptions } from "cors";
import type { RequestHandler } from "express";
import helmet from "helmet";
import { ForbiddenError } from "../utils/errors.js";

export function createSecurityMiddleware(corsOrigins: readonly string[]): RequestHandler[] {
  const allowedOriginSet = new Set(corsOrigins);

  const corsOptions: CorsOptions = {
    origin: (origin, callback) => {
      // Allow non-browser clients (e.g., mobile native requests or server health checks) with no Origin header.
      if (!origin) {
        callback(null, true);
        return;
      }

      if (allowedOriginSet.has(origin)) {
        callback(null, true);
        return;
      }

      callback(new ForbiddenError(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id", "Idempotency-Key"],
    exposedHeaders: ["X-Request-Id"],
  };

  return [
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
    cors(corsOptions),
  ];
}
