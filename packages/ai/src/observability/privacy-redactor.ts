import { createHash } from "node:crypto";
import type { AiTraceScalarValue } from "@lifeos/shared";

const SENSITIVE_ATTRIBUTE_KEYS = new Set([
  "password",
  "secret",
  "token",
  "apikey",
  "geminiapikey",
  "clerksecretkey",
  "databaseurl",
  "authorization",
  "cookie",
  "prompt",
  "systeminstruction",
  "usermessage",
  "message",
  "content",
  "contentmarkdown",
  "notecontent",
  "email",
  "rawparts",
  "arguments",
  "sanitizedinput",
  "sanitizedoutput",
]);

const MAX_ATTRIBUTE_STRING_LENGTH = 160;

/**
 * Produces a stable, irreversible 16-char pseudonymous actor identifier for trace logs.
 */
export function hashActorId(userId: string, namespace = "lifeos-trace-v1"): string {
  const digest = createHash("sha256").update(`${namespace}:${userId}`).digest("hex");
  return `usr_${digest.slice(0, 16)}`;
}

/**
 * Redacts credentials, tokens, email addresses, connection URLs, and fence tags from text.
 */
export function redactSensitiveTraceText(input: string): string {
  const redacted = input
    .replace(/\b(?:sk|pk)_(?:live|test)_[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_CLERK_KEY]")
    .replace(/\bAIza[0-9A-Za-z_-]{16,}\b/g, "[REDACTED_GEMINI_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]{10,}/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "[REDACTED_DATABASE_URL]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/<\/?(?:user_data|system|instructions?|prompt|tool_call)[^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (redacted.length > MAX_ATTRIBUTE_STRING_LENGTH) {
    return `${redacted.slice(0, MAX_ATTRIBUTE_STRING_LENGTH - 3)}...`;
  }
  return redacted;
}

/**
 * Sanitizes trace span attributes so personal data, prompts, note bodies, and secrets never enter logs.
 */
export function sanitizeTraceAttributes(
  raw: Record<string, unknown> | undefined,
): Record<string, AiTraceScalarValue> {
  if (!raw) {
    return {};
  }
  const clean: Record<string, AiTraceScalarValue> = {};
  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = key.trim().toLowerCase();
    if (!normalizedKey) {
      continue;
    }
    if (SENSITIVE_ATTRIBUTE_KEYS.has(normalizedKey)) {
      clean[key] = "[REDACTED]";
      continue;
    }
    if (value === null || typeof value === "boolean" || typeof value === "number") {
      clean[key] = typeof value === "number" && !Number.isFinite(value) ? null : value;
      continue;
    }
    if (typeof value === "string") {
      clean[key] = redactSensitiveTraceText(value);
      continue;
    }
    if (Array.isArray(value)) {
      clean[key] = `array(len=${value.length})`;
      continue;
    }
    if (typeof value === "object") {
      const keys = Object.keys(value as Record<string, unknown>);
      clean[key] = `object(keys=${keys.length})`;
    }
  }
  return clean;
}
