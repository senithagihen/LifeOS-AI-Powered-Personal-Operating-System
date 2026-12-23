import type {
  CreateHabitInput,
  HabitDto,
  HabitLogDto,
  ListHabitLogsQuery,
  ListHabitsQuery,
  UpdateHabitInput,
  UpsertHabitLogInput,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import { formatLocalDate } from "../../../utils/timezone.js";
import type {
  HabitExistingRecord,
  HabitListResult,
  HabitRepositoryPort,
} from "../habits.repository.js";
import { assertValidHabitLogDate, computeHabitStats } from "../habits.streak.js";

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

function createInMemoryHabitRepo(): HabitRepositoryPort {
  const habits = new Map<string, HabitDto & { deletedAt: Date | null }>();
  const logsByHabit = new Map<string, HabitLogDto[]>();
  let seq = 1;

  return {
    async verifyGoalOwnership() {
      return true;
    },
    async create(userId, _today, input: CreateHabitInput) {
      const id = `50000000-0000-4000-8000-00000000000${seq++}`;
      const now = new Date().toISOString();
      const habit: HabitDto & { deletedAt: Date | null } = {
        id,
        userId,
        goalId: input.goalId ?? null,
        title: input.title,
        description: input.description ?? null,
        frequencyType: input.frequencyType,
        targetDaysOfWeek: input.targetDaysOfWeek,
        targetCountPerPeriod: input.targetCountPerPeriod,
        unit: input.unit ?? null,
        preferredWindow: input.preferredWindow,
        isArchived: false,
        stats: {
          currentStreak: 0,
          longestStreak: 0,
          completionRate30d: 0,
          completedToday: false,
          todayCount: 0,
        },
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      habits.set(id, habit);
      logsByHabit.set(id, []);
      return habit;
    },
    async list(userId, userLocalToday, query: ListHabitsQuery): Promise<HabitListResult> {
      const items = [...habits.values()]
        .filter(
          (h) =>
            h.deletedAt === null && h.userId === userId && (query.includeArchived || !h.isArchived),
        )
        .map((h) => ({
          ...h,
          stats: computeHabitStats({
            frequencyType: h.frequencyType,
            targetDaysOfWeek: h.targetDaysOfWeek,
            targetCountPerPeriod: h.targetCountPerPeriod,
            logs: logsByHabit.get(h.id) ?? [],
            userLocalToday,
          }),
        }));
      return { items, total: items.length };
    },
    async findByIdForUser(habitId, userId, userLocalToday) {
      const h = habits.get(habitId);
      if (!h || h.deletedAt !== null || h.userId !== userId) return null;
      return {
        ...h,
        stats: computeHabitStats({
          frequencyType: h.frequencyType,
          targetDaysOfWeek: h.targetDaysOfWeek,
          targetCountPerPeriod: h.targetCountPerPeriod,
          logs: logsByHabit.get(h.id) ?? [],
          userLocalToday,
        }),
      };
    },
    async findExistingForUser(habitId, userId): Promise<HabitExistingRecord | null> {
      const h = habits.get(habitId);
      if (!h || h.deletedAt !== null || h.userId !== userId) return null;
      return {
        id: h.id,
        userId: h.userId,
        frequencyType: h.frequencyType,
        targetDaysOfWeek: h.targetDaysOfWeek,
        targetCountPerPeriod: h.targetCountPerPeriod,
      };
    },
    async update(habitId, _today, input: UpdateHabitInput) {
      const h = habits.get(habitId)!;
      const updated = { ...h, ...input, updatedAt: new Date().toISOString() };
      habits.set(habitId, updated);
      return updated;
    },
    async softDelete(habitId) {
      habits.get(habitId)!.deletedAt = new Date();
    },
    async upsertLog(habitId, _userId, localDate, input: UpsertHabitLogInput, isCompleted) {
      const list = logsByHabit.get(habitId) ?? [];
      const existingIdx = list.findIndex((l) => l.localDate === localDate);
      const entry: HabitLogDto = {
        id:
          existingIdx >= 0 ? list[existingIdx]!.id : `51000000-0000-4000-8000-00000000000${seq++}`,
        habitId,
        localDate,
        completedCount: input.completedCount,
        isCompleted,
        note: input.note ?? null,
        loggedAt: new Date().toISOString(),
      };
      if (existingIdx >= 0) {
        list[existingIdx] = entry;
      } else {
        list.push(entry);
      }
      logsByHabit.set(habitId, list);
      return entry;
    },
    async listLogs(habitId, _userId, _query: ListHabitLogsQuery) {
      return logsByHabit.get(habitId) ?? [];
    },
  };
}

describe("Habit Tracking Module & Streak Engine", () => {
  it("computes DAILY, SPECIFIC_DAYS, and WEEKLY_COUNT streaks accurately", () => {
    const dailyStats = computeHabitStats({
      frequencyType: "DAILY",
      targetDaysOfWeek: [],
      targetCountPerPeriod: 1,
      userLocalToday: "2026-12-23",
      logs: [
        { localDate: "2026-12-21", completedCount: 1, isCompleted: true },
        { localDate: "2026-12-22", completedCount: 1, isCompleted: true },
        { localDate: "2026-12-23", completedCount: 1, isCompleted: true },
      ],
    });
    expect(dailyStats.currentStreak).toBe(3);
    expect(dailyStats.longestStreak).toBe(3);
    expect(dailyStats.completedToday).toBe(true);

    // SPECIFIC_DAYS: Mon (1), Wed (3), Fri (5) -> Dec 21 (Mon) & Dec 23 (Wed) = streak of 2
    const specificStats = computeHabitStats({
      frequencyType: "SPECIFIC_DAYS",
      targetDaysOfWeek: [1, 3, 5],
      targetCountPerPeriod: 1,
      userLocalToday: "2026-12-23",
      logs: [
        { localDate: "2026-12-21", completedCount: 1, isCompleted: true },
        { localDate: "2026-12-23", completedCount: 1, isCompleted: true },
      ],
    });
    expect(specificStats.currentStreak).toBe(2);

    // WEEKLY_COUNT: 2x per week
    const weeklyStats = computeHabitStats({
      frequencyType: "WEEKLY_COUNT",
      targetDaysOfWeek: [],
      targetCountPerPeriod: 2,
      userLocalToday: "2026-12-23",
      weekStartsOn: 1,
      logs: [
        { localDate: "2026-12-14", completedCount: 1, isCompleted: true },
        { localDate: "2026-12-16", completedCount: 1, isCompleted: true },
        { localDate: "2026-12-21", completedCount: 1, isCompleted: true },
        { localDate: "2026-12-23", completedCount: 1, isCompleted: true },
      ],
    });
    expect(weeklyStats.currentStreak).toBe(2);
  });

  it("enforces 7-day backfill window and rejects future dates", () => {
    expect(() => assertValidHabitLogDate("2026-12-24", "2026-12-23")).toThrow();
    expect(() => assertValidHabitLogDate("2026-12-10", "2026-12-23")).toThrow();
    expect(() => assertValidHabitLogDate("2026-12-16", "2026-12-23")).not.toThrow();
  });

  it("handles idempotent check-ins and streak calculation via Supertest", async () => {
    const habitRepo = createInMemoryHabitRepo();
    const authRepo: UserProfileRepositoryPort = {
      findByClerkUserId: async () => USER_A,
      upsertFromClerkIdentity: async () => USER_A,
    };

    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: authRepo,
      habitRepository: habitRepo,
      resolveClerkAuth: async () => ({ clerkUserId: USER_A.clerkUserId, sessionId: "s" }),
    });

    const createRes = await request(app).post("/api/v1/habits").send({
      title: "Hydrate",
      frequencyType: "DAILY",
      targetCountPerPeriod: 8,
      unit: "glasses",
    });
    expect(createRes.status).toBe(201);
    const habitId = createRes.body.data.id as string;

    const today = formatLocalDate(new Date(), "UTC");
    // Partial log (4/8) should not mark completed
    const partialRes = await request(app)
      .put(`/api/v1/habits/${habitId}/logs/${today}`)
      .send({ completedCount: 4 });
    expect(partialRes.status).toBe(200);
    expect(partialRes.body.data.isCompleted).toBe(false);

    // Full log (8/8) marks completed and updates streak
    const doneRes = await request(app)
      .put(`/api/v1/habits/${habitId}/logs/${today}`)
      .send({ completedCount: 8 });
    expect(doneRes.status).toBe(200);
    expect(doneRes.body.data.isCompleted).toBe(true);

    const getRes = await request(app).get(`/api/v1/habits/${habitId}`);
    expect(getRes.body.data.stats.currentStreak).toBe(1);
    expect(getRes.body.data.stats.todayCount).toBe(8);
  });
});
