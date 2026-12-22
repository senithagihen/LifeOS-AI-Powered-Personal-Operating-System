import { z } from "zod";

const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

const RawEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(LOG_LEVELS).default("info"),
    CORS_ORIGINS: z.string().default("http://localhost:3000"),
    DATABASE_URL: z.string().optional(),
    CLERK_SECRET_KEY: z.string().optional(),
    CLERK_PUBLISHABLE_KEY: z.string().optional(),
    CLERK_WEBHOOK_SIGNING_SECRET: z.string().optional(),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().min(1).default(120),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production") {
      if (!data.DATABASE_URL || data.DATABASE_URL.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["DATABASE_URL"],
          message: "DATABASE_URL is required in production",
        });
      }
      if (!data.CLERK_SECRET_KEY || data.CLERK_SECRET_KEY.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["CLERK_SECRET_KEY"],
          message: "CLERK_SECRET_KEY is required in production",
        });
      }
    }
  });

export interface AppEnv {
  nodeEnv: "development" | "test" | "production";
  port: number;
  logLevel: (typeof LOG_LEVELS)[number];
  corsOrigins: string[];
  databaseUrl: string;
  clerkSecretKey?: string;
  clerkPublishableKey?: string;
  clerkWebhookSigningSecret?: string;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
}

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const parsed = RawEnvSchema.parse(raw);

  const corsOrigins = parsed.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const defaultDatabaseUrl =
    parsed.NODE_ENV === "production"
      ? ""
      : "postgresql://postgres:postgres@localhost:5432/lifeos?schema=public";

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    logLevel: parsed.NODE_ENV === "test" ? "silent" : parsed.LOG_LEVEL,
    corsOrigins,
    databaseUrl:
      parsed.DATABASE_URL && parsed.DATABASE_URL.trim().length > 0
        ? parsed.DATABASE_URL.trim()
        : defaultDatabaseUrl,
    clerkSecretKey:
      parsed.CLERK_SECRET_KEY && parsed.CLERK_SECRET_KEY.trim().length > 0
        ? parsed.CLERK_SECRET_KEY.trim()
        : undefined,
    clerkPublishableKey:
      parsed.CLERK_PUBLISHABLE_KEY && parsed.CLERK_PUBLISHABLE_KEY.trim().length > 0
        ? parsed.CLERK_PUBLISHABLE_KEY.trim()
        : undefined,
    clerkWebhookSigningSecret:
      parsed.CLERK_WEBHOOK_SIGNING_SECRET && parsed.CLERK_WEBHOOK_SIGNING_SECRET.trim().length > 0
        ? parsed.CLERK_WEBHOOK_SIGNING_SECRET.trim()
        : undefined,
    rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
    rateLimitMaxRequests: parsed.RATE_LIMIT_MAX_REQUESTS,
  };
}

let cachedEnv: AppEnv | undefined;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}
