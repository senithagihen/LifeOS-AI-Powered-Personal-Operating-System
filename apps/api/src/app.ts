import { API_V1_PREFIX } from "@lifeos/shared";
import express, { type Express } from "express";
import type { Logger } from "pino";
import { getEnv, type AppEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { checkDatabaseHealth, getPrismaClient } from "./config/prisma.js";
import { AuthController } from "./controllers/auth.controller.js";
import { HealthController } from "./controllers/health.controller.js";
import { createAuthContextMiddleware } from "./middleware/auth-context.js";
import {
  createClerkSessionMiddleware,
  createRequireClerkAuthMiddleware,
  type ClerkAuthResolver,
} from "./middleware/clerk-auth.js";
import { createErrorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createApiRateLimiter } from "./middleware/rate-limit.js";
import { createRequestLoggerMiddleware } from "./middleware/request-logger.js";
import { createSecurityMiddleware } from "./middleware/security.js";
import {
  UserProfileRepository,
  type UserProfileRepositoryPort,
} from "./repositories/user-profile.repository.js";
import { createApiV1Router } from "./routes/index.js";
import { AuthContextService } from "./services/auth-context.service.js";
import { HealthService } from "./services/health.service.js";

export interface CreateAppDeps {
  env?: AppEnv;
  logger?: Logger;
  checkDatabase?: () => Promise<boolean>;
  userProfileRepository?: UserProfileRepositoryPort;
  resolveClerkAuth?: ClerkAuthResolver;
}

export function createApp(deps: CreateAppDeps = {}): Express {
  const env = deps.env ?? getEnv();
  const logger = deps.logger ?? createLogger(env.logLevel);

  const checkDatabase = deps.checkDatabase ?? (() => checkDatabaseHealth());
  const userProfileRepo =
    deps.userProfileRepository ?? new UserProfileRepository(getPrismaClient());

  const healthService = new HealthService(checkDatabase);
  const authContextService = new AuthContextService(userProfileRepo);

  const healthController = new HealthController(healthService);
  const authController = new AuthController();

  const requireClerkAuth = createRequireClerkAuthMiddleware({
    clerkEnabled: Boolean(env.clerkSecretKey),
    resolveAuth: deps.resolveClerkAuth,
  });
  const requireAuthContext = createAuthContextMiddleware(authContextService);

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(createRequestLoggerMiddleware(logger));
  app.use(createSecurityMiddleware(env.corsOrigins));
  app.use(express.json({ limit: "1mb" }));
  app.use(
    createApiRateLimiter({
      windowMs: env.rateLimitWindowMs,
      maxRequests: env.rateLimitMaxRequests,
    }),
  );

  if (!deps.resolveClerkAuth) {
    app.use(createClerkSessionMiddleware(env));
  }

  // Root liveness probe for container orchestrators
  app.get("/health", healthController.getLiveness);

  // Versioned API routes
  app.use(
    API_V1_PREFIX,
    createApiV1Router({
      healthController,
      authController,
      requireAuth: [requireClerkAuth, requireAuthContext],
    }),
  );

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
