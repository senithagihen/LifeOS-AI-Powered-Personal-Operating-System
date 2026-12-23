import type { AnalyticsSummaryQuery } from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedQuery } from "../../utils/request.js";
import type { AnalyticsService } from "./analytics.service.js";

export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  getSummary = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<AnalyticsSummaryQuery>(req);
      const summary = await this.analyticsService.getSummary(actor, query);
      sendSuccess(res, req, summary, 200);
    } catch (error) {
      next(error);
    }
  };
}
