import {
  CompleteOnboardingSchema,
  DeleteAccountSchema,
  UpdateUserProfileSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { UsersController } from "./users.controller.js";

export function createUsersRouter(
  controller: UsersController,
  requireAuth: RequestHandler[],
  sensitiveRateLimiter?: RequestHandler,
): Router {
  const router = Router();
  const limitMiddleware: RequestHandler[] = sensitiveRateLimiter ? [sensitiveRateLimiter] : [];

  router.use(...requireAuth);

  router.get("/me", controller.getMe);
  router.patch("/me", validateRequest({ body: UpdateUserProfileSchema }), controller.updateMe);
  router.post(
    "/me/onboarding",
    validateRequest({ body: CompleteOnboardingSchema }),
    controller.completeOnboarding,
  );
  router.get("/me/export", ...limitMiddleware, controller.exportData);
  router.delete(
    "/me",
    ...limitMiddleware,
    validateRequest({ body: DeleteAccountSchema }),
    controller.deleteAccount,
  );

  return router;
}
