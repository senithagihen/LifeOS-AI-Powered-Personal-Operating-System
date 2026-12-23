import { redactSensitivePatterns } from "../security/sanitizer.js";

export type McpLogLevel = "info" | "warn" | "error";

export interface McpLogMetadata {
  event: string;
  userId?: string;
  sessionId?: string;
  toolName?: string;
  resourceUri?: string;
  promptName?: string;
  status?: "ok" | "denied" | "error";
  errorCode?: string;
  durationMs?: number;
  resultCount?: number;
}

export interface McpLoggerPort {
  info(meta: McpLogMetadata, message: string): void;
  warn(meta: McpLogMetadata, message: string): void;
  error(meta: McpLogMetadata, message: string): void;
}

/**
 * Privacy-preserving stderr logger for MCP.
 * Strictly writes ONLY non-PII operational metadata to stderr so STDIO JSON-RPC
 * frames on stdout remain uncorrupted and private user content / tokens never appear in logs.
 */
export class StderrMcpLogger implements McpLoggerPort {
  constructor(private readonly silent = false) {}

  private write(level: McpLogLevel, meta: McpLogMetadata, message: string): void {
    if (this.silent) return;
    const safePayload = {
      timestamp: new Date().toISOString(),
      level,
      service: "lifeos-mcp-server",
      event: meta.event,
      userId: meta.userId,
      sessionId: meta.sessionId,
      toolName: meta.toolName,
      resourceUri: meta.resourceUri,
      promptName: meta.promptName,
      status: meta.status,
      errorCode: meta.errorCode,
      durationMs: meta.durationMs,
      resultCount: meta.resultCount,
      message: redactSensitivePatterns(message),
    };
    process.stderr.write(`${JSON.stringify(safePayload)}\n`);
  }

  info(meta: McpLogMetadata, message: string): void {
    this.write("info", meta, message);
  }

  warn(meta: McpLogMetadata, message: string): void {
    this.write("warn", meta, message);
  }

  error(meta: McpLogMetadata, message: string): void {
    this.write("error", meta, message);
  }
}

export function createSilentMcpLogger(): McpLoggerPort {
  return new StderrMcpLogger(true);
}
