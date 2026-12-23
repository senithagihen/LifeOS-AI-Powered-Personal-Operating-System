import type { AnalyticsSummaryDto, AnalyticsSummaryQuery } from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { ValidationError } from "../../utils/errors.js";
import {
  type AnalyticsRepositoryPort,
  computeAnalyticsSummary,
  resolveAnalyticsPeriod,
} from "./analytics.repository.js";

export class AnalyticsService {
  constructor(private readonly analyticsRepo: AnalyticsRepositoryPort) {}

  async getSummary(
    actor: AuthenticatedUserContext,
    query: AnalyticsSummaryQuery,
  ): Promise<AnalyticsSummaryDto> {
    const period = resolveAnalyticsPeriod(
      query.range,
      actor.timezone,
      query.fromDate,
      query.toDate,
    );

    if (period.toDate < period.fromDate) {
      throw new ValidationError("toDate must be on or after fromDate", [
        { path: "toDate", message: "toDate must be on or after fromDate" },
      ]);
    }

    const snapshot = await this.analyticsRepo.fetchUserSnapshot(
      actor.userId,
      period.fromUtc,
      period.toUtc,
      period.fromDate,
      period.toDate,
    );

    return computeAnalyticsSummary({
      range: query.range,
      fromDate: period.fromDate,
      toDate: period.toDate,
      timezone: actor.timezone,
      now: new Date(),
      dayCount: period.dayCount,
      snapshot,
    });
  }
}
