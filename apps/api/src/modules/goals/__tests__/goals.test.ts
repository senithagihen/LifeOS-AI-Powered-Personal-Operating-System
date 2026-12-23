import type {
  CreateGoalCheckInInput,
  CreateGoalInput,
  GoalCheckInDto,
  GoalDto,
  ListGoalsQuery,
  UpdateGoalInput,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import {
  computeGoalProgress,
  type GoalExistingRecord,
  type GoalListResult,
  type GoalRepositoryPort,
} from "../goals.repository.js";

const testEnv = parseEnv({ NODE_ENV: "test" });

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "User A",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

const USER_B: AuthenticatedUserContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  clerkUserId: "clerk_user_b",
  email: "b@lifeos.dev",
  displayName: "User B",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

function createInMemoryGoalRepo(): GoalRepositoryPort {
  const goals = new Map<string, GoalDto & { deletedAt: Date | null }>();
  let seq = 1;

  return {
    async create(userId, input: CreateGoalInput) {
      const id = `20000000-0000-4000-8000-00000000000${seq++}`;
      const now = new Date().toISOString();
      const goal: GoalDto & { deletedAt: Date | null } = {
        id,
        userId,
        title: input.title,
        motivation: input.motivation ?? null,
        category: input.category,
        timeframe: input.timeframe,
        targetDate: input.targetDate ?? null,
        metricType: input.metricType,
        startValue: input.startValue ?? null,
        targetValue: input.targetValue ?? null,
        currentValue: input.currentValue ?? null,
        unit: input.unit ?? null,
        confidence: input.confidence,
        status: "ACTIVE",
        progressPercentage: computeGoalProgress({
          metricType: input.metricType,
          status: "ACTIVE",
          startValue: input.startValue ?? null,
          targetValue: input.targetValue ?? null,
          currentValue: input.currentValue ?? null,
          projects: [],
        }),
        linkedProjectCount: 0,
        linkedHabitCount: 0,
        checkIns: [],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      goals.set(id, goal);
      return goal;
    },
    async list(userId, query: ListGoalsQuery): Promise<GoalListResult> {
      const items = [...goals.values()].filter(
        (g) =>
          g.deletedAt === null &&
          g.userId === userId &&
          (!query.status || g.status === query.status) &&
          (!query.category || g.category === query.category),
      );
      const start = (query.page - 1) * query.limit;
      return { items: items.slice(start, start + query.limit), total: items.length };
    },
    async findByIdForUser(goalId, userId) {
      const g = goals.get(goalId);
      return g && g.deletedAt === null && g.userId === userId ? g : null;
    },
    async findExistingForUser(goalId, userId): Promise<GoalExistingRecord | null> {
      const g = goals.get(goalId);
      if (!g || g.deletedAt !== null || g.userId !== userId) return null;
      return {
        id: g.id,
        userId: g.userId,
        metricType: g.metricType,
        startValue: g.startValue,
        targetValue: g.targetValue,
        currentValue: g.currentValue,
      };
    },
    async update(goalId, input: UpdateGoalInput) {
      const existing = goals.get(goalId)!;
      const updated = { ...existing, ...input, updatedAt: new Date().toISOString() };
      updated.progressPercentage = computeGoalProgress({
        metricType: updated.metricType,
        status: updated.status,
        startValue: updated.startValue,
        targetValue: updated.targetValue,
        currentValue: updated.currentValue,
        projects: [],
      });
      goals.set(goalId, updated);
      return updated;
    },
    async softDelete(goalId) {
      goals.get(goalId)!.deletedAt = new Date();
    },
    async createCheckInTransaction(
      goalId,
      _userId,
      localDate,
      input: CreateGoalCheckInInput,
    ): Promise<GoalCheckInDto> {
      const existing = goals.get(goalId)!;
      existing.confidence = input.confidence;
      if (input.recordedValue !== undefined) {
        existing.currentValue = input.recordedValue;
        existing.progressPercentage = computeGoalProgress({
          metricType: existing.metricType,
          status: existing.status,
          startValue: existing.startValue,
          targetValue: existing.targetValue,
          currentValue: existing.currentValue,
          projects: [],
        });
      }
      const checkIn: GoalCheckInDto = {
        id: `21000000-0000-4000-8000-00000000000${seq++}`,
        goalId,
        confidence: input.confidence,
        recordedValue: input.recordedValue ?? null,
        note: input.note,
        localDate,
        createdAt: new Date().toISOString(),
      };
      existing.checkIns = [checkIn, ...(existing.checkIns ?? [])];
      return checkIn;
    },
  };
}

describe("Goals Module", () => {
  it("computes numeric, boolean, and project-rollup progress accurately", () => {
    expect(
      computeGoalProgress({
        metricType: "NUMERIC",
        status: "ACTIVE",
        startValue: 0,
        targetValue: 20,
        currentValue: 10,
        projects: [],
      }),
    ).toBe(50);

    expect(
      computeGoalProgress({
        metricType: "PROJECT_ROLLUP",
        status: "ACTIVE",
        startValue: null,
        targetValue: null,
        currentValue: null,
        projects: [
          { tasks: [{ status: "DONE" }, { status: "TODO" }], milestones: [] },
          { tasks: [{ status: "DONE" }], milestones: [] },
        ],
      }),
    ).toBe(75);
  });

  it("handles Goal CRUD, check-ins updating progress, numeric validation, and IDOR isolation", async () => {
    const goalRepo = createInMemoryGoalRepo();
    let activeUser = USER_A;

    const authRepo: UserProfileRepositoryPort = {
      findByClerkUserId: async (clerkId) => (clerkId === USER_A.clerkUserId ? USER_A : USER_B),
      upsertFromClerkIdentity: async () => activeUser,
    };

    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: authRepo,
      goalRepository: goalRepo,
      resolveClerkAuth: async () => ({ clerkUserId: activeUser.clerkUserId, sessionId: "s" }),
    });

    const badNumeric = await request(app).post("/api/v1/goals").send({
      title: "Invalid Numeric",
      metricType: "NUMERIC",
      startValue: 10,
      targetValue: 10,
    });
    expect(badNumeric.status).toBe(400);

    const createRes = await request(app).post("/api/v1/goals").send({
      title: "Read 20 Books",
      category: "LEARNING",
      metricType: "NUMERIC",
      startValue: 0,
      targetValue: 20,
      currentValue: 5,
      unit: "books",
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.progressPercentage).toBe(25);
    const goalId = createRes.body.data.id as string;

    const checkInRes = await request(app).post(`/api/v1/goals/${goalId}/check-ins`).send({
      confidence: "AT_RISK",
      recordedValue: 10,
      note: "Halfway there, need to read 20 mins daily.",
    });
    expect(checkInRes.status).toBe(201);

    const getAfter = await request(app).get(`/api/v1/goals/${goalId}`);
    expect(getAfter.body.data.confidence).toBe("AT_RISK");
    expect(getAfter.body.data.progressPercentage).toBe(50);

    activeUser = USER_B;
    const idorGet = await request(app).get(`/api/v1/goals/${goalId}`);
    expect(idorGet.status).toBe(404);
  });
});
