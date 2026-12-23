import pino, { type Logger } from "pino";
import { getEnv } from "./env.js";

export function createLogger(level?: string): Logger {
  const env = getEnv();
  return pino({
    name: "lifeos-api",
    level: level ?? env.logLevel,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "headers.authorization",
        "headers.cookie",
        "*.password",
        "*.secret",
        "*.token",
        "*.apiKey",
        "*.geminiApiKey",
        "*.prompt",
        "*.systemInstruction",
        "*.content",
        "*.message",
      ],
      censor: "[REDACTED]",
    },
    base: {
      service: "lifeos-api",
      env: env.nodeEnv,
    },
  });
}
