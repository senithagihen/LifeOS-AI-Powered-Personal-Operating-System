import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import { type AnalyticsRepositoryPort, computeAnalyticsSummary } from "../analytics.repository.js";

const testEnv = parseEnv({ NODE_ENV: "test" });

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "User A",
  role: "USER",
  timezone: "Asia/Colombo",
  onboardingCompleted: true,
};

describe("Productivity Analytics & OpenAPI Documentation", () => {
  it("computes completion rate, focus minutes, habit adherence, and goal confidence distribution", () => {
    const summary = computeAnalyticsSummary({
      range: "7d",
      fromDate: "2026-12-17",
      toDate: "2026-12-23",
      timezone: "Asia/Colombo",
      now: new Date("2026-12-23T10:00:00Z"),
      dayCount: 7,
      snapshot: {
        tasks: [
          { status: "DONE", dueAt: new Date("2026-12-22T10:00:00Z"), completedAt: new Date() },
          { status: "TODO", dueAt: new Date("2026-12-21T10:00:00Z"), completedAt: null },
          { status: "CANCELLED", dueAt: null, completedAt: null },
        ],
        calendarEvents: [
          {
            eventType: "FOCUS",
            status: "COMPLETED",
            startAt: new Date("2026-12-23T08:00:00Z"),
            endAt: new Date("2026-12-23T09:30:00Z"),
          },
          {
            eventType: "MEETING",
            status: "SCHEDULED",
            startAt: new Date("2026-12-23T11:00:00Z"),
            endAt: new Date("2026-12-23T11:30:00Z"),
          },
        ],
        activeHabitCount: 2,
        completedHabitLogsCount: 7,
        goals: [
          { status: "ACTIVE", confidence: "ON_TRACK" },
          { status: "ACTIVE", confidence: "AT_RISK" },
          { status: "ACHIEVED", confidence: "ON_TRACK" },
        ],
        projects: [{ status: "ACTIVE" }, { status: "COMPLETED" }],
      },
    });

    expect(summary.tasks).toEqual({
      planned: 2,
      completed: 1,
      completionRate: 50,
      overdue: 1,
    });
    expect(summary.calendar).toEqual({
      scheduledMinutes: 120,
      completedMinutes: 90,
      minutesByType: { FOCUS: 90, MEETING: 30, PERSONAL: 0, HABIT: 0, BREAK: 0 },
    });
    expect(summary.habits.adherenceRate).toBe(50);
    expect(summary.goals).toEqual({
      activeCount: 2,
      achievedCount: 1,
      byConfidence: { ON_TRACK: 1, AT_RISK: 1, OFF_TRACK: 0 },
    });
  });

  it("serves GET /api/v1/analytics/summary and complete OpenAPI 3.1 spec + Swagger UI", async () => {
    const analyticsRepo: AnalyticsRepositoryPort = {
      async fetchUserSnapshot() {
        return {
          tasks: [],
          calendarEvents: [],
          activeHabitCount: 0,
          completedHabitLogsCount: 0,
          goals: [],
          projects: [],
        };
      },
    };

    const authRepo: UserProfileRepositoryPort = {
      findByClerkUserId: async () => USER_A,
      upsertFromClerkIdentity: async () => USER_A,
    };

    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: authRepo,
      analyticsRepository: analyticsRepo,
      resolveClerkAuth: async () => ({ clerkUserId: USER_A.clerkUserId, sessionId: "s" }),
    });

    const summaryRes = await request(app).get("/api/v1/analytics/summary?range=30d");
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.period.range).toBe("30d");
    expect(summaryRes.body.data.period.timezone).toBe("Asia/Colombo");

    const badRange = await request(app).get(
      "/api/v1/analytics/summary?fromDate=2026-12-23&toDate=2026-12-20",
    );
    expect(badRange.status).toBe(400);

    const openApiRes = await request(app).get("/api/v1/openapi.json");
    expect(openApiRes.status).toBe(200);
    expect(openApiRes.body.openapi).toBe("3.1.0");
    expect(openApiRes.body.paths["/users/me"]).toBeDefined();
    expect(openApiRes.body.paths["/tasks"]).toBeDefined();
    expect(openApiRes.body.paths["/projects"]).toBeDefined();
    expect(openApiRes.body.paths["/goals"]).toBeDefined();
    expect(openApiRes.body.paths["/habits"]).toBeDefined();
    expect(openApiRes.body.paths["/calendar-events"]).toBeDefined();
    expect(openApiRes.body.paths["/notes"]).toBeDefined();
    expect(openApiRes.body.paths["/notifications"]).toBeDefined();
    expect(openApiRes.body.paths["/analytics/summary"]).toBeDefined();

    const docsRes = await request(app).get("/api/v1/docs/");
    expect(docsRes.status).toBe(200);
    expect(docsRes.text).toContain('id="swagger-ui"');
  });
});
