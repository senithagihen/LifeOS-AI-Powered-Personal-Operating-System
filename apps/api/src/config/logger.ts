import pino, { type DestinationStream, type Logger } from "pino";
import { getEnv } from "./env.js";

export const LOGGER_REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  "headers.authorization",
  "headers.cookie",
  "*.password",
  "*.secret",
  "*.token",
  "*.apiKey",
  "*.geminiApiKey",
  "*.clerkSecretKey",
  "*.databaseUrl",
  "*.prompt",
  "*.systemInstruction",
  "*.content",
  "*.contentMarkdown",
  "*.noteContent",
  "*.userMessage",
  "*.message",
  "*.email",
  "*.rawParts",
  "*.clerkUserId",
  "userId",
  "*.userId",
];

export function createLogger(level?: string, destination?: DestinationStream): Logger {
  const env = getEnv();
  const options: pino.LoggerOptions = {
    name: "lifeos-api",
    level: level ?? env.logLevel,
    redact: {
      paths: LOGGER_REDACT_PATHS,
      censor: "[REDACTED]",
    },
    base: {
      service: "lifeos-api",
      env: env.nodeEnv,
    },
  };
  return destination ? pino(options, destination) : pino(options);
}
