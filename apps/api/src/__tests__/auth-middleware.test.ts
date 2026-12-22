import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { parseEnv } from "../config/env.js";
import { createLogger } from "../config/logger.js";
import { createRequireClerkAuthMiddleware } from "../middleware/clerk-auth.js";
import { createErrorHandler } from "../middleware/error-handler.js";
import { createRequestLoggerMiddleware } from "../middleware/request-logger.js";
import type { UserProfileRepositoryPort } from "../repositories/user-profile.repository.js";
import { AuthContextService } from "../services/auth-context.service.js";
import type { AuthenticatedUserContext, ClerkAuthIdentity } from "../types/auth.types.js";
import {
  assertOwnership,
  assertRole,
  getAuthenticatedContext,
  scopeByUser,
} from "../utils/authorization.js";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../utils/errors.js";

const testEnv = parseEnv({
  NODE_ENV: "test",
  PORT: "4000",
  CORS_ORIGINS: "http://localhost:3000",
});

function createMockUserRepo(
  existingUser: AuthenticatedUserContext | null,
): UserProfileRepositoryPort & {
  findByClerkUserId: ReturnType<typeof vi.fn>;
  upsertFromClerkIdentity: ReturnType<typeof vi.fn>;
} {
  const provisionedUser: AuthenticatedUserContext = existingUser ?? {
    userId: "11111111-1111-4111-8111-111111111111",
    clerkUserId: "user_clerk_123",
    email: "alex@example.com",
    displayName: "Alex",
    role: "USER",
    timezone: "UTC",
    onboardingCompleted: false,
  };

  return {
    findByClerkUserId: vi.fn().mockResolvedValue(existingUser),
    upsertFromClerkIdentity: vi.fn().mockResolvedValue(provisionedUser),
  };
}

describe("Clerk Authentication & Authorization Middleware", () => {
  it("rejects protected requests with 401 when Clerk auth is not configured and no resolver exists", async () => {
    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: createMockUserRepo(null),
    });

    const response = await request(app).get("/api/v1/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(response.body.error.requestId).toBeTruthy();
  });

  it("rejects requests with 401 when Clerk token verification returns null or throws", async () => {
    const logger = createLogger("silent");
    const app = express();
    app.use(createRequestLoggerMiddleware(logger));
    app.get(
      "/protected",
      createRequireClerkAuthMiddleware({
        clerkEnabled: true,
        resolveAuth: () => {
          throw new Error("Invalid JWT signature");
        },
      }),
      (_req, res) => res.json({ ok: true }),
    );
    app.use(createErrorHandler(logger));

    const response = await request(app).get("/protected");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(response.body.error.message).toBe("Invalid or expired authentication token");
  });

  it("resolves AuthenticatedUserContext from verified Clerk identity and ignores client-supplied userId", async () => {
    const verifiedUser: AuthenticatedUserContext = {
      userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      clerkUserId: "clerk_verified_user",
      email: "maya@lifeos.dev",
      displayName: "Maya",
      role: "USER",
      timezone: "America/New_York",
      onboardingCompleted: true,
    };
    const mockRepo = createMockUserRepo(verifiedUser);

    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: mockRepo,
      resolveClerkAuth: async (): Promise<ClerkAuthIdentity> => ({
        clerkUserId: "clerk_verified_user",
        sessionId: "sess_123",
        email: "maya@lifeos.dev",
      }),
    });

    const response = await request(app)
      .get("/api/v1/auth/me?userId=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
      .set("x-user-id", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");

    expect(response.status).toBe(200);
    expect(mockRepo.findByClerkUserId).toHaveBeenCalledWith("clerk_verified_user");
    expect(response.body.data).toEqual(verifiedUser);
    expect(response.body.data.userId).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(response.body.meta.requestId).toBeTruthy();
  });

  it("provisions a new UserProfile via upsert when an authenticated Clerk user logs in for the first time", async () => {
    const mockRepo = createMockUserRepo(null);
    const service = new AuthContextService(mockRepo);

    const context = await service.resolveAuthenticatedUser({
      clerkUserId: "user_clerk_123",
      sessionId: "sess_abc",
      email: "alex@example.com",
      displayName: "Alex",
    });

    expect(mockRepo.findByClerkUserId).toHaveBeenCalledWith("user_clerk_123");
    expect(mockRepo.upsertFromClerkIdentity).toHaveBeenCalledTimes(1);
    expect(context.userId).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("enforces authorization helpers for role checks and cross-tenant ownership isolation", () => {
    const userA: AuthenticatedUserContext = {
      userId: "user-a-uuid",
      clerkUserId: "clerk-a",
      email: "a@example.com",
      displayName: "User A",
      role: "USER",
      timezone: "UTC",
      onboardingCompleted: true,
    };

    expect(() => getAuthenticatedContext({} as express.Request)).toThrow(UnauthorizedError);
    expect(() => assertRole(userA, ["ADMIN"])).toThrow(ForbiddenError);
    expect(() => assertRole(userA, ["USER", "PRO_USER"])).not.toThrow();

    expect(() => assertOwnership("user-b-uuid", userA, "Task")).toThrow(NotFoundError);
    expect(() => assertOwnership("user-a-uuid", userA, "Task")).not.toThrow();
    expect(scopeByUser(userA)).toEqual({ userId: "user-a-uuid" });
  });
});
