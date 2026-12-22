import type { NextFunction, Request, Response } from "express";
import type { HealthService } from "../services/health.service.js";
import { sendSuccess } from "../utils/api-response.js";

export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  getLiveness = (req: Request, res: Response): void => {
    const status = this.healthService.getLiveness();
    sendSuccess(res, req, status, 200);
  };

  getReadiness = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const readiness = await this.healthService.getReadiness();
      const statusCode = readiness.status === "ok" ? 200 : 503;
      sendSuccess(res, req, readiness, statusCode);
    } catch (error) {
      next(error);
    }
  };
}
