import { z } from "zod";

const McpRawEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LIFEOS_API_BASE_URL: z.string().url().default("http://localhost:4000"),
    MCP_TRANSPORT: z.enum(["stdio", "http"]).default("stdio"),
    MCP_HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
    MCP_HTTP_HOST: z.string().trim().min(1).default("127.0.0.1"),
    MCP_ALLOWED_ORIGINS: z
      .string()
      .default("http://localhost:3000,http://127.0.0.1:3000,http://localhost:6274"),
    LIFEOS_MCP_AUTH_TOKEN: z.string().optional(),
    LIFEOS_MCP_APPROVED_PROJECT_IDS: z.string().optional(),
    MCP_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "silent"]).default("info"),
  })
  .superRefine((data, ctx) => {
    if (
      data.NODE_ENV === "production" &&
      data.MCP_ALLOWED_ORIGINS.split(",")
        .map((o) => o.trim())
        .includes("*")
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["MCP_ALLOWED_ORIGINS"],
        message: "Wildcard '*' is forbidden in MCP_ALLOWED_ORIGINS in production",
      });
    }
  });

export interface McpServerEnv {
  nodeEnv: "development" | "test" | "production";
  apiBaseUrl: string;
  transport: "stdio" | "http";
  httpPort: number;
  httpHost: string;
  allowedOrigins: string[];
  stdioAuthToken?: string;
  approvedProjectIds?: string[];
  requestTimeoutMs: number;
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "silent";
}

export function parseMcpEnv(raw: Record<string, string | undefined>): McpServerEnv {
  const parsed = McpRawEnvSchema.parse(raw);

  const allowedOrigins = parsed.MCP_ALLOWED_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const approvedIds = parsed.LIFEOS_MCP_APPROVED_PROJECT_IDS
    ? parsed.LIFEOS_MCP_APPROVED_PROJECT_IDS.split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : undefined;

  return {
    nodeEnv: parsed.NODE_ENV,
    apiBaseUrl: parsed.LIFEOS_API_BASE_URL.replace(/\/+$/, ""),
    transport: parsed.MCP_TRANSPORT,
    httpPort: parsed.MCP_HTTP_PORT,
    httpHost: parsed.MCP_HTTP_HOST,
    allowedOrigins,
    stdioAuthToken:
      parsed.LIFEOS_MCP_AUTH_TOKEN && parsed.LIFEOS_MCP_AUTH_TOKEN.trim().length > 0
        ? parsed.LIFEOS_MCP_AUTH_TOKEN.trim()
        : undefined,
    approvedProjectIds: approvedIds && approvedIds.length > 0 ? approvedIds : undefined,
    requestTimeoutMs: parsed.MCP_REQUEST_TIMEOUT_MS,
    logLevel: parsed.NODE_ENV === "test" ? "silent" : parsed.LOG_LEVEL,
  };
}
