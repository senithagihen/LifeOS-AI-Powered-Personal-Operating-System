import { APP_NAME, HealthStatusSchema, type HealthStatus } from "@lifeos/shared";

export class HealthService {
  constructor(private readonly checkDatabase: () => Promise<boolean>) {}

  getLiveness(): HealthStatus {
    return HealthStatusSchema.parse({
      status: "ok",
      service: `${APP_NAME}-api`,
      timestamp: new Date().toISOString(),
    });
  }

  async getReadiness(): Promise<HealthStatus> {
    const dbUp = await this.checkDatabase();
    return HealthStatusSchema.parse({
      status: dbUp ? "ok" : "degraded",
      service: `${APP_NAME}-api`,
      timestamp: new Date().toISOString(),
      checks: {
        database: dbUp ? "up" : "down",
      },
    });
  }
}
