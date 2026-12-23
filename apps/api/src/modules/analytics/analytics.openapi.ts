import { AnalyticsSummaryDtoSchema, AnalyticsSummaryQuerySchema } from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerAnalyticsOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("AnalyticsSummary", AnalyticsSummaryDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/analytics/summary",
    tags: ["Analytics"],
    summary:
      "Compute productivity summary metrics across tasks, calendar, habits, goals, and projects",
    querySchema: AnalyticsSummaryQuerySchema,
    responses: {
      200: { description: "Productivity analytics summary", schema: AnalyticsSummaryDtoSchema },
    },
  });
}
