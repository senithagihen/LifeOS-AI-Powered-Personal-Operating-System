import { describe, expect, it } from "vitest";
import { parseEnv } from "../config/env.js";

describe("Production Environment Validation & Pool Configuration", () => {
  it("requires DATABASE_URL and CLERK_SECRET_KEY in production and rejects wildcard CORS", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "",
        CLERK_SECRET_KEY: "sk_live_test",
      }),
    ).toThrow(/DATABASE_URL/i);

    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/lifeos?sslmode=require",
        CLERK_SECRET_KEY: "",
      }),
    ).toThrow(/CLERK_SECRET_KEY/i);

    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@db.example.com:5432/lifeos?sslmode=require",
        CLERK_SECRET_KEY: "sk_live_test",
        CORS_ORIGINS: "*",
      }),
    ).toThrow(/CORS_ORIGINS/i);
  });

  it("parses reverse proxy hops and bounded pg.Pool settings in production", () => {
    const parsed = parseEnv({
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:pass@db.example.com:5432/lifeos?sslmode=require",
      CLERK_SECRET_KEY: "sk_live_test",
      CORS_ORIGINS: "https://app.lifeos.example.com,https://www.lifeos.example.com",
      TRUST_PROXY: "2",
      DB_POOL_MAX: "25",
      DB_IDLE_TIMEOUT_MS: "45000",
      DB_CONNECTION_TIMEOUT_MS: "7500",
    });

    expect(parsed.trustProxy).toBe(2);
    expect(parsed.dbPoolMax).toBe(25);
    expect(parsed.dbIdleTimeoutMs).toBe(45_000);
    expect(parsed.dbConnectionTimeoutMs).toBe(7_500);
    expect(parsed.corsOrigins).toEqual([
      "https://app.lifeos.example.com",
      "https://www.lifeos.example.com",
    ]);
  });
});
