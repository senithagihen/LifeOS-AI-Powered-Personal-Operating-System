import { Router, type RequestHandler } from "express";
import type { AuthController } from "../controllers/auth.controller.js";
import type { HealthController } from "../controllers/health.controller.js";
import { createAuthRouter } from "./auth.routes.js";
import { createHealthRouter } from "./health.routes.js";

export interface ApiV1RouterDeps {
  healthController: HealthController;
  authController: AuthController;
  requireAuth: RequestHandler[];
}

export function createApiV1Router(deps: ApiV1RouterDeps): Router {
  const router = Router();

  router.use(createHealthRouter(deps.healthController));
  router.use(
    "/auth",
    createAuthRouter({ controller: deps.authController, requireAuth: deps.requireAuth }),
  );

  return router;
}
