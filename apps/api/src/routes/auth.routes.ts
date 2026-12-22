import { Router, type RequestHandler } from "express";
import type { AuthController } from "../controllers/auth.controller.js";

export interface AuthRouterDeps {
  controller: AuthController;
  requireAuth: RequestHandler[];
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();

  router.get("/me", ...deps.requireAuth, deps.controller.getCurrentUser);

  return router;
}
