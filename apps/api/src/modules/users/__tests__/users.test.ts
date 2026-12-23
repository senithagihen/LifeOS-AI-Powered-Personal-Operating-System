import type {
  CompleteOnboardingInput,
  UpdateUserProfileInput,
  UserProfileDto,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type { UserDataExport, UsersRepositoryPort } from "../users.repository.js";

const testEnv = parseEnv({ NODE_ENV: "test" });

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "Alex",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: false,
};

function createInMemoryUsersRepo(): UsersRepositoryPort & { deletedUserIds: string[] } {
  const store = new Map<string, UserProfileDto>([
    [
      USER_A.userId,
      {
        id: USER_A.userId,
        clerkUserId: USER_A.clerkUserId,
        email: USER_A.email,
        displayName: USER_A.displayName,
        role: USER_A.role,
        timezone: USER_A.timezone,
        onboardingCompleted: USER_A.onboardingCompleted,
        avatarUrl: null,
        weekStartsOn: 1,
        workHoursStart: "09:00",
        workHoursEnd: "17:30",
        focusAreas: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
  ]);
  const deletedUserIds: string[] = [];

  return {
    deletedUserIds,
    async findProfileById(userId) {
      return store.get(userId) ?? null;
    },
    async updateProfile(userId, input: UpdateUserProfileInput) {
      const existing = store.get(userId)!;
      const updated = { ...existing, ...input, updatedAt: new Date().toISOString() };
      store.set(userId, updated);
      return updated;
    },
    async completeOnboarding(userId, input: CompleteOnboardingInput) {
      const existing = store.get(userId)!;
      const updated = {
        ...existing,
        ...input,
        onboardingCompleted: true,
        updatedAt: new Date().toISOString(),
      };
      store.set(userId, updated);
      return updated;
    },
    async exportAllData(userId): Promise<UserDataExport | null> {
      const profile = store.get(userId);
      if (!profile) return null;
      return {
        exportedAt: new Date().toISOString(),
        profile,
        goals: [],
        projects: [],
        tasks: [],
        habits: [],
        calendarEvents: [],
        notes: [],
      };
    },
    async deleteAccountCascade(userId) {
      store.delete(userId);
      deletedUserIds.push(userId);
    },
  };
}

describe("User Profile Module", () => {
  it("handles profile retrieval, IANA timezone/work-hour validation, onboarding, export, and account deletion", async () => {
    const usersRepo = createInMemoryUsersRepo();
    const authRepo: UserProfileRepositoryPort = {
      findByClerkUserId: async () => USER_A,
      upsertFromClerkIdentity: async () => USER_A,
    };

    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: authRepo,
      usersRepository: usersRepo,
      resolveClerkAuth: async () => ({ clerkUserId: USER_A.clerkUserId, sessionId: "sess_a" }),
    });

    const getRes = await request(app).get("/api/v1/users/me");
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.onboardingCompleted).toBe(false);

    const badTz = await request(app).patch("/api/v1/users/me").send({ timezone: "Invalid/Zone" });
    expect(badTz.status).toBe(400);

    const badHours = await request(app)
      .patch("/api/v1/users/me")
      .send({ workHoursStart: "18:00", workHoursEnd: "09:00" });
    expect(badHours.status).toBe(400);

    const onboardRes = await request(app)
      .post("/api/v1/users/me/onboarding")
      .send({
        displayName: "Alex Rivera",
        timezone: "Asia/Colombo",
        weekStartsOn: 1,
        workHoursStart: "09:00",
        workHoursEnd: "17:30",
        focusAreas: ["Work", "Health"],
      });
    expect(onboardRes.status).toBe(200);
    expect(onboardRes.body.data.onboardingCompleted).toBe(true);
    expect(onboardRes.body.data.timezone).toBe("Asia/Colombo");

    const exportRes = await request(app).get("/api/v1/users/me/export");
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.profile.displayName).toBe("Alex Rivera");

    const badDelete = await request(app).delete("/api/v1/users/me").send({ confirmText: "NO" });
    expect(badDelete.status).toBe(400);

    const delRes = await request(app).delete("/api/v1/users/me").send({ confirmText: "DELETE" });
    expect(delRes.status).toBe(204);
    expect(usersRepo.deletedUserIds).toEqual([USER_A.userId]);
  });
});
