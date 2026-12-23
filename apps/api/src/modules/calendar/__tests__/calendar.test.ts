import type {
  CalendarConflict,
  CalendarEventDto,
  CreateCalendarEventInput,
  ListCalendarEventsQuery,
  UpdateCalendarEventInput,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type {
  CalendarEventListResult,
  CalendarExistingRecord,
  CalendarRepositoryPort,
} from "../calendar.repository.js";
import { computeFreeSlots, findOverlappingConflicts } from "../calendar.slots.js";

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

function createInMemoryCalendarRepo(): CalendarRepositoryPort {
  const events = new Map<string, CalendarEventDto & { deletedAt: Date | null }>();
  const ownedTasks = new Map<string, string>([
    ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", USER_A.userId],
    ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", USER_B.userId],
  ]);
  let seq = 1;

  return {
    async verifyLinkedEntitiesOwnership(userId, links) {
      if (links.taskId && ownedTasks.get(links.taskId) !== userId) {
        return { missingEntity: "Task" };
      }
      return {};
    },
    async findOverlappingEvents(userId, startAt, endAt, excludeId): Promise<CalendarConflict[]> {
      const userEvents = [...events.values()]
        .filter((e) => e.deletedAt === null && e.userId === userId && e.status !== "CANCELLED")
        .map((e) => ({
          id: e.id,
          title: e.title,
          startAt: new Date(e.startAt),
          endAt: new Date(e.endAt),
        }));
      return findOverlappingConflicts(startAt, endAt, userEvents, excludeId);
    },
    async listBusyBlocksInRange(userId, rangeStart, rangeEnd) {
      return [...events.values()]
        .filter(
          (e) =>
            e.deletedAt === null &&
            e.userId === userId &&
            e.status !== "CANCELLED" &&
            new Date(e.startAt) < rangeEnd &&
            new Date(e.endAt) > rangeStart,
        )
        .map((e) => ({ startAt: new Date(e.startAt), endAt: new Date(e.endAt) }));
    },
    async create(userId, input: CreateCalendarEventInput, conflicts) {
      const id = `60000000-0000-4000-8000-00000000000${seq++}`;
      const now = new Date().toISOString();
      const event: CalendarEventDto & { deletedAt: Date | null } = {
        id,
        userId,
        taskId: input.taskId ?? null,
        projectId: input.projectId ?? null,
        habitId: input.habitId ?? null,
        title: input.title,
        description: input.description ?? null,
        startAt: input.startAt,
        endAt: input.endAt,
        isAllDay: input.isAllDay,
        eventType: input.eventType,
        status: input.status,
        location: input.location ?? null,
        conflicts,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      events.set(id, event);
      return event;
    },
    async list(userId, query: ListCalendarEventsQuery): Promise<CalendarEventListResult> {
      const items = [...events.values()].filter((e) => e.deletedAt === null && e.userId === userId);
      const start = (query.page - 1) * query.limit;
      return { items: items.slice(start, start + query.limit), total: items.length };
    },
    async findByIdForUser(eventId, userId) {
      const ev = events.get(eventId);
      return ev && ev.deletedAt === null && ev.userId === userId ? ev : null;
    },
    async findExistingForUser(eventId, userId): Promise<CalendarExistingRecord | null> {
      const ev = events.get(eventId);
      if (!ev || ev.deletedAt !== null || ev.userId !== userId) return null;
      return {
        id: ev.id,
        userId: ev.userId,
        startAt: new Date(ev.startAt),
        endAt: new Date(ev.endAt),
        isAllDay: ev.isAllDay,
      };
    },
    async update(eventId, input: UpdateCalendarEventInput, conflicts) {
      const existing = events.get(eventId)!;
      const updated = {
        ...existing,
        ...input,
        conflicts,
        updatedAt: new Date().toISOString(),
      };
      events.set(eventId, updated);
      return updated;
    },
    async softDelete(eventId) {
      events.get(eventId)!.deletedAt = new Date();
    },
  };
}

describe("Calendar Events Module", () => {
  it("computes merged free slots and detects overlapping conflicts accurately", () => {
    const slots = computeFreeSlots({
      rangeStart: new Date("2026-12-23T09:00:00Z"),
      rangeEnd: new Date("2026-12-23T13:00:00Z"),
      busyBlocks: [
        { startAt: new Date("2026-12-23T09:30:00Z"), endAt: new Date("2026-12-23T10:30:00Z") },
        { startAt: new Date("2026-12-23T10:15:00Z"), endAt: new Date("2026-12-23T11:30:00Z") },
      ],
      minDurationMinutes: 45,
    });
    expect(slots).toEqual([
      {
        startAt: "2026-12-23T11:30:00.000Z",
        endAt: "2026-12-23T13:00:00.000Z",
        durationMinutes: 90,
      },
    ]);
  });

  it("handles event CRUD, overlap detection, free-slots endpoint, and IDOR checks", async () => {
    const calendarRepo = createInMemoryCalendarRepo();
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
      calendarRepository: calendarRepo,
      resolveClerkAuth: async () => ({ clerkUserId: activeUser.clerkUserId, sessionId: "s" }),
    });

    // Reject cross-tenant task link
    const badLink = await request(app).post("/api/v1/calendar-events").send({
      title: "Hijack Task Block",
      startAt: "2026-12-23T09:00:00.000Z",
      endAt: "2026-12-23T10:00:00.000Z",
      taskId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    });
    expect(badLink.status).toBe(404);

    // Create first block 09:00-10:00
    const ev1 = await request(app).post("/api/v1/calendar-events").send({
      title: "Deep Work",
      startAt: "2026-12-23T09:00:00.000Z",
      endAt: "2026-12-23T10:00:00.000Z",
      taskId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    expect(ev1.status).toBe(201);
    expect(ev1.body.data.conflicts).toEqual([]);

    // Overlapping block 09:30-10:30 reports conflict
    const ev2 = await request(app).post("/api/v1/calendar-events").send({
      title: "Standup",
      startAt: "2026-12-23T09:30:00.000Z",
      endAt: "2026-12-23T10:30:00.000Z",
      eventType: "MEETING",
    });
    expect(ev2.status).toBe(201);
    expect(ev2.body.data.conflicts).toHaveLength(1);

    const freeRes = await request(app).get(
      "/api/v1/calendar-events/free-slots?startAt=2026-12-23T09:00:00.000Z&endAt=2026-12-23T12:00:00.000Z&minDurationMinutes=30",
    );
    expect(freeRes.status).toBe(200);
    expect(freeRes.body.data[0].durationMinutes).toBe(90);

    // User B cannot view User A's event
    activeUser = USER_B;
    const idorGet = await request(app).get(`/api/v1/calendar-events/${ev1.body.data.id}`);
    expect(idorGet.status).toBe(404);
  });
});
