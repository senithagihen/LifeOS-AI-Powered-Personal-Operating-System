import { AnalyticsSummaryQuerySchema } from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { AnalyticsController } from "./analytics.controller.js";

export function createAnalyticsRouter(
  controller: AnalyticsController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get(
    "/summary",
    validateRequest({ query: AnalyticsSummaryQuerySchema }),
    controller.getSummary,
  );

  return router;
}
