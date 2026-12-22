import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createApp } from "../app.js";
import { parseEnv } from "../config/env.js";
import { createLogger } from "../config/logger.js";
import { createErrorHandler, notFoundHandler } from "../middleware/error-handler.js";
import { createRequestLoggerMiddleware } from "../middleware/request-logger.js";
import { validateRequest } from "../middleware/validate-request.js";
import type { UserProfileRepositoryPort } from "../repositories/user-profile.repository.js";
import { ConflictError, ServiceUnavailableError } from "../utils/errors.js";

const testEnv = parseEnv({
  NODE_ENV: "test",
  PORT: "4000",
  CORS_ORIGINS: "http://localhost:3000",
});

const stubUserRepo: UserProfileRepositoryPort = {
  findByClerkUserId: async () => null,
  upsertFromClerkIdentity: async () => {
    throw new Error("Not expected in error-handler test");
  },
};

describe("Error Handling, Validation, Versioning & Health", () => {
  it("returns 200 on /health and /api/v1/ready when DB is healthy, and 503 when DB is down", async () => {
    const healthyApp = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: stubUserRepo,
    });

    const liveness = await request(healthyApp).get("/health");
    expect(liveness.status).toBe(200);
    expect(liveness.body.data.status).toBe("ok");
    expect(liveness.headers["x-request-id"]).toBeTruthy();

    const ready = await request(healthyApp).get("/api/v1/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.data.checks.database).toBe("up");

    const degradedApp = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => false,
      userProfileRepository: stubUserRepo,
    });

    const degradedReady = await request(degradedApp).get("/api/v1/ready");
    expect(degradedReady.status).toBe(503);
    expect(degradedReady.body.data.status).toBe("degraded");
    expect(degradedReady.body.data.checks.database).toBe("down");
  });

  it("formats Zod validation errors cleanly on body and query under Express 5", async () => {
    const logger = createLogger("silent");
    const app = express();
    app.use(createRequestLoggerMiddleware(logger));
    app.use(express.json());

    app.post(
      "/items",
      validateRequest({
        query: z.object({ limit: z.coerce.number().int().min(1).max(10) }),
        body: z.object({ title: z.string().min(3) }),
      }),
      (req, res) => {
        res.status(200).json({ validated: req.validated });
      },
    );
    app.use(createErrorHandler(logger));

    const badRes = await request(app).post("/items?limit=99").send({ title: "ab" });
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe("VALIDATION_ERROR");
    expect(badRes.body.error.details.length).toBeGreaterThan(0);

    const okRes = await request(app).post("/items?limit=5").send({ title: "Valid Task" });
    expect(okRes.status).toBe(200);
    expect(okRes.body.validated).toEqual({
      query: { limit: 5 },
      body: { title: "Valid Task" },
    });
  });

  it("maps AppError subclasses, Prisma P2002/P2025, malformed JSON, and unknown errors safely", async () => {
    const logger = createLogger("silent");
    const app = express();
    app.use(createRequestLoggerMiddleware(logger));
    app.use(express.json());

    app.get("/conflict", (_req, _res, next) => next(new ConflictError("Duplicate slug")));
    app.get("/ai-down", (_req, _res, next) =>
      next(new ServiceUnavailableError("Gemini unavailable", "AI_UNAVAILABLE")),
    );
    app.get("/prisma-p2002", (_req, _res, next) => {
      const err = Object.assign(new Error("Unique constraint failed"), {
        name: "PrismaClientKnownRequestError",
        code: "P2002",
      });
      next(err);
    });
    app.get("/prisma-p2025", (_req, _res, next) => {
      const err = Object.assign(new Error("Record not found"), {
        name: "PrismaClientKnownRequestError",
        code: "P2025",
      });
      next(err);
    });
    app.get("/unexpected", (_req, _res, next) => {
      next(new Error("postgres://secret-connection-string crashed"));
    });
    app.post("/json-check", (_req, res) => res.json({ ok: true }));

    app.use(notFoundHandler);
    app.use(createErrorHandler(logger));

    const conflict = await request(app).get("/conflict").set("x-request-id", "req-test-1");
    expect(conflict.status).toBe(409);
    expect(conflict.body).toEqual({
      error: { code: "CONFLICT", message: "Duplicate slug", requestId: "req-test-1" },
    });

    const aiDown = await request(app).get("/ai-down");
    expect(aiDown.status).toBe(503);
    expect(aiDown.body.error.code).toBe("AI_UNAVAILABLE");

    const p2002 = await request(app).get("/prisma-p2002");
    expect(p2002.status).toBe(409);
    expect(p2002.body.error.code).toBe("CONFLICT");

    const p2025 = await request(app).get("/prisma-p2025");
    expect(p2025.status).toBe(404);
    expect(p2025.body.error.code).toBe("NOT_FOUND");

    const unexpected = await request(app).get("/unexpected");
    expect(unexpected.status).toBe(500);
    expect(unexpected.body.error.code).toBe("INTERNAL_ERROR");
    expect(unexpected.body.error.message).not.toContain("secret-connection-string");

    const malformedJson = await request(app)
      .post("/json-check")
      .set("Content-Type", "application/json")
      .send('{"broken":');
    expect(malformedJson.status).toBe(400);
    expect(malformedJson.body.error.code).toBe("INVALID_JSON");

    const notFound = await request(app).get("/api/v1/does-not-exist");
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe("NOT_FOUND");
  });

  it("enforces request rate limiting with standard 429 error envelope", async () => {
    const rateLimitedEnv = parseEnv({
      NODE_ENV: "test",
      RATE_LIMIT_WINDOW_MS: "60000",
      RATE_LIMIT_MAX_REQUESTS: "2",
    });

    const app = createApp({
      env: rateLimitedEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: stubUserRepo,
    });

    const r1 = await request(app).get("/api/v1/ready");
    const r2 = await request(app).get("/api/v1/ready");
    const r3 = await request(app).get("/api/v1/ready");

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe("RATE_LIMITED");
  });

  it("fails fast on missing required production environment variables", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        PORT: "4000",
      }),
    ).toThrow();
  });
});
