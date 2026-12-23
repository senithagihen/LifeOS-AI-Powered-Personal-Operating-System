import type {
  CalendarContextCandidate,
  GoalContextCandidate,
  HabitContextCandidate,
  TaskContextCandidate,
  UserProfileContextData,
} from "@lifeos/ai";
import type { PrismaClient } from "@prisma/client";

export interface DomainContextSnapshot {
  profile: UserProfileContextData;
  tasks: TaskContextCandidate[];
  goals: GoalContextCandidate[];
  habits: HabitContextCandidate[];
  calendarEvents: CalendarContextCandidate[];
}

export interface ContextRetrieverRepositoryPort {
  fetchDomainCandidates(
    userId: string,
    timezone: string,
    options?: { includeCompletedTasks?: boolean },
  ): Promise<DomainContextSnapshot>;
}

function formatLocalDate(timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function computeGoalProgress(goal: {
  metricType: string;
  status: string;
  startValue: unknown;
  targetValue: unknown;
  currentValue: unknown;
}): number {
  if (goal.status === "ACHIEVED") return 100;
  if (goal.metricType === "NUMERIC" && goal.targetValue !== null) {
    const start = Number(goal.startValue ?? 0);
    const target = Number(goal.targetValue);
    const current = Number(goal.currentValue ?? start);
    if (target === start) return 0;
    const pct = Math.round(((current - start) / (target - start)) * 100);
    return Math.max(0, Math.min(100, pct));
  }
  return 0;
}

export class ContextRetrieverRepository implements ContextRetrieverRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async fetchDomainCandidates(
    userId: string,
    fallbackTimezone: string,
    options: { includeCompletedTasks?: boolean } = {},
  ): Promise<DomainContextSnapshot> {
    const now = new Date();
    const calStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const calEnd = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const profileRow = await this.prisma.userProfile.findFirst({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        displayName: true,
        timezone: true,
        workHoursStart: true,
        workHoursEnd: true,
        focusAreas: true,
      },
    });

    const tz = profileRow?.timezone ?? fallbackTimezone ?? "UTC";
    const localToday = formatLocalDate(tz);

    const [taskRows, goalRows, habitRows, eventRows] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          userId,
          deletedAt: null,
          ...(options.includeCompletedTasks
            ? { status: { not: "CANCELLED" } }
            : { status: { in: ["TODO", "IN_PROGRESS"] } }),
        },
        include: {
          project: { select: { title: true } },
        },
        orderBy: [{ priority: "desc" }, { dueAt: "asc" }, { updatedAt: "desc" }],
        take: 40,
      }),
      this.prisma.goal.findMany({
        where: { userId, deletedAt: null, status: "ACTIVE" },
        orderBy: { updatedAt: "desc" },
        take: 15,
      }),
      this.prisma.habit.findMany({
        where: { userId, deletedAt: null, isArchived: false },
        include: {
          logs: {
            where: {
              userId,
              localDate: localToday,
            },
            take: 1,
          },
        },
        take: 20,
      }),
      this.prisma.calendarEvent.findMany({
        where: {
          userId,
          deletedAt: null,
          status: { not: "CANCELLED" },
          startAt: { lt: calEnd },
          endAt: { gt: calStart },
        },
        orderBy: { startAt: "asc" },
        take: 30,
      }),
    ]);

    const eventsWithConflict = eventRows.map((ev, idx) => {
      const hasConflict = eventRows.some(
        (other, otherIdx) =>
          otherIdx !== idx && ev.startAt < other.endAt && ev.endAt > other.startAt,
      );
      return {
        id: ev.id,
        title: ev.title,
        eventType: ev.eventType,
        status: ev.status,
        startAt: ev.startAt.toISOString(),
        endAt: ev.endAt.toISOString(),
        hasConflict,
      };
    });

    return {
      profile: {
        userId,
        displayName: profileRow?.displayName ?? "User",
        timezone: tz,
        workHoursStart: profileRow?.workHoursStart ?? "09:00",
        workHoursEnd: profileRow?.workHoursEnd ?? "17:30",
        focusAreas: profileRow?.focusAreas ?? [],
        localDate: localToday,
      },
      tasks: taskRows.map((t) => {
        const dueDateStr = t.dueAt ? formatLocalDateInRange(t.dueAt, tz) : null;
        return {
          id: t.id,
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueAt: t.dueAt?.toISOString() ?? null,
          estimatedMinutes: t.estimatedMinutes,
          projectTitle: t.project?.title ?? null,
          tags: t.tags,
          isOverdue: Boolean(dueDateStr && dueDateStr < localToday && t.status !== "DONE"),
          isDueToday: Boolean(dueDateStr && dueDateStr === localToday),
        };
      }),
      goals: goalRows.map((g) => ({
        id: g.id,
        title: g.title,
        category: g.category,
        timeframe: g.timeframe,
        confidence: g.confidence,
        progressPercentage: computeGoalProgress(g),
        targetDate: g.targetDate ? g.targetDate.toISOString().slice(0, 10) : null,
      })),
      habits: habitRows.map((h) => ({
        id: h.id,
        title: h.title,
        preferredWindow: h.preferredWindow,
        completedToday: Boolean(h.logs[0]?.isCompleted),
        currentStreak: h.logs[0]?.isCompleted ? 1 : 0,
        completionRate30d: h.logs[0]?.isCompleted ? 100 : 0,
      })),
      calendarEvents: eventsWithConflict,
    };
  }
}

function formatLocalDateInRange(date: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}
