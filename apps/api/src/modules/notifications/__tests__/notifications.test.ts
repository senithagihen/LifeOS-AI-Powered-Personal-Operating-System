import type {
  ListNotificationsQuery,
  NotificationDto,
  NotificationPreferenceDto,
  NotificationType,
  PushDeviceDto,
  RegisterPushDeviceInput,
  UpdateNotificationPreferenceInput,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type {
  NotificationListResult,
  NotificationRepositoryPort,
} from "../notifications.repository.js";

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

function createInMemoryNotificationRepo(): NotificationRepositoryPort {
  const notifId = "90000000-0000-4000-8000-000000000001";
  const notifications = new Map<string, NotificationDto>([
    [
      notifId,
      {
        id: notifId,
        userId: USER_A.userId,
        type: "TASK_DUE",
        title: "Task due soon",
        body: "Finish PRD review",
        targetEntityType: "Task",
        targetEntityId: null,
        isRead: false,
        readAt: null,
        scheduledFor: new Date().toISOString(),
        deliveredAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      },
    ],
  ]);
  const prefs = new Map<string, NotificationPreferenceDto>();
  const devices = new Map<string, PushDeviceDto>();

  return {
    async list(userId, query: ListNotificationsQuery): Promise<NotificationListResult> {
      const userNotifs = [...notifications.values()].filter((n) => n.userId === userId);
      const filtered = userNotifs.filter(
        (n) => (!query.unreadOnly || !n.isRead) && (!query.type || n.type === query.type),
      );
      return {
        items: filtered,
        total: filtered.length,
        unreadCount: userNotifs.filter((n) => !n.isRead).length,
      };
    },
    async markRead(id, userId) {
      const n = notifications.get(id);
      if (!n || n.userId !== userId) return null;
      n.isRead = true;
      n.readAt = new Date().toISOString();
      return n;
    },
    async markAllRead(userId) {
      let count = 0;
      for (const n of notifications.values()) {
        if (n.userId === userId && !n.isRead) {
          n.isRead = true;
          n.readAt = new Date().toISOString();
          count += 1;
        }
      }
      return { updatedCount: count };
    },
    async listPreferences(userId) {
      return [...prefs.values()].filter((p) => p.userId === userId);
    },
    async upsertPreference(
      userId,
      type: NotificationType,
      input: UpdateNotificationPreferenceInput,
    ): Promise<NotificationPreferenceDto> {
      const key = `${userId}:${type}`;
      const existing = prefs.get(key);
      const updated: NotificationPreferenceDto = {
        id: existing?.id ?? "91000000-0000-4000-8000-000000000001",
        userId,
        type,
        inAppEnabled: input.inAppEnabled ?? existing?.inAppEnabled ?? true,
        pushEnabled: input.pushEnabled ?? existing?.pushEnabled ?? true,
        leadTimeMinutes: input.leadTimeMinutes ?? existing?.leadTimeMinutes ?? 15,
        quietHoursStart:
          input.quietHoursStart !== undefined
            ? input.quietHoursStart
            : (existing?.quietHoursStart ?? null),
        quietHoursEnd:
          input.quietHoursEnd !== undefined
            ? input.quietHoursEnd
            : (existing?.quietHoursEnd ?? null),
      };
      prefs.set(key, updated);
      return updated;
    },
    async registerPushDevice(userId, input: RegisterPushDeviceInput): Promise<PushDeviceDto> {
      const device: PushDeviceDto = {
        id: "92000000-0000-4000-8000-000000000001",
        userId,
        expoPushToken: input.expoPushToken,
        platform: input.platform,
        isActive: true,
        lastSeenAt: new Date().toISOString(),
      };
      devices.set(input.expoPushToken, device);
      return device;
    },
  };
}

describe("Notifications Module", () => {
  it("lists notifications, enforces mark-read ownership, updates preferences, and registers push devices", async () => {
    const notifRepo = createInMemoryNotificationRepo();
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
      notificationRepository: notifRepo,
      resolveClerkAuth: async () => ({ clerkUserId: activeUser.clerkUserId, sessionId: "s" }),
    });

    const listRes = await request(app).get("/api/v1/notifications?unreadOnly=true");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.unreadCount).toBe(1);
    const notifId = listRes.body.data.items[0].id as string;

    // User B cannot mark User A's notification read
    activeUser = USER_B;
    const idorRead = await request(app).patch(`/api/v1/notifications/${notifId}/read`);
    expect(idorRead.status).toBe(404);

    activeUser = USER_A;
    const markRes = await request(app).patch(`/api/v1/notifications/${notifId}/read`);
    expect(markRes.status).toBe(200);
    expect(markRes.body.data.isRead).toBe(true);

    const prefRes = await request(app)
      .put("/api/v1/notifications/preferences/HABIT_REMINDER")
      .send({
        pushEnabled: true,
        leadTimeMinutes: 30,
        quietHoursStart: "22:00",
        quietHoursEnd: "07:00",
      });
    expect(prefRes.status).toBe(200);
    expect(prefRes.body.data.quietHoursStart).toBe("22:00");

    const deviceRes = await request(app).post("/api/v1/notifications/devices").send({
      expoPushToken: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
      platform: "ANDROID",
    });
    expect(deviceRes.status).toBe(201);
  });
});
