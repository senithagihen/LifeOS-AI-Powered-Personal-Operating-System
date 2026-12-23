import type { AnalyticsRange, AnalyticsSummaryDto } from "@lifeos/shared";
import type { PrismaClient } from "@prisma/client";
import { addDaysToLocalDate, formatLocalDate, getLocalDayBoundsUtc } from "../../utils/timezone.js";

export interface AnalyticsSnapshotData {
  tasks: Array<{ status: string; dueAt: Date | null; completedAt: Date | null }>;
  calendarEvents: Array<{
    eventType: "FOCUS" | "MEETING" | "PERSONAL" | "HABIT" | "BREAK";
    status: "SCHEDULED" | "COMPLETED" | "MISSED" | "CANCELLED";
    startAt: Date;
    endAt: Date;
  }>;
  activeHabitCount: number;
  completedHabitLogsCount: number;
  goals: Array<{
    status: "ACTIVE" | "ACHIEVED" | "ABANDONED";
    confidence: "ON_TRACK" | "AT_RISK" | "OFF_TRACK";
  }>;
  projects: Array<{ status: string }>;
}

export interface AnalyticsRepositoryPort {
  fetchUserSnapshot(
    userId: string,
    fromUtc: Date,
    toUtc: Date,
    fromLocalDate: string,
    toLocalDate: string,
  ): Promise<AnalyticsSnapshotData>;
}

export function computeAnalyticsSummary(params: {
  range: AnalyticsRange;
  fromDate: string;
  toDate: string;
  timezone: string;
  now: Date;
  dayCount: number;
  snapshot: AnalyticsSnapshotData;
}): AnalyticsSummaryDto {
  const { snapshot, now } = params;
  const nonCancelledTasks = snapshot.tasks.filter((t) => t.status !== "CANCELLED");
  const completedTasks = nonCancelledTasks.filter((t) => t.status === "DONE").length;
  const overdueTasks = nonCancelledTasks.filter(
    (t) =>
      (t.status === "TODO" || t.status === "IN_PROGRESS") &&
      t.dueAt !== null &&
      t.dueAt.getTime() < now.getTime(),
  ).length;
  const completionRate =
    nonCancelledTasks.length > 0
      ? Math.round((completedTasks / nonCancelledTasks.length) * 100)
      : 0;

  const minutesByType = {
    FOCUS: 0,
    MEETING: 0,
    PERSONAL: 0,
    HABIT: 0,
    BREAK: 0,
  };
  let scheduledMinutes = 0;
  let completedMinutes = 0;

  for (const ev of snapshot.calendarEvents) {
    if (ev.status === "CANCELLED") continue;
    const mins = Math.max(0, Math.round((ev.endAt.getTime() - ev.startAt.getTime()) / 60_000));
    scheduledMinutes += mins;
    if (ev.status === "COMPLETED") {
      completedMinutes += mins;
    }
    minutesByType[ev.eventType] += mins;
  }

  const expectedHabitLogs = snapshot.activeHabitCount * params.dayCount;
  const adherenceRate =
    expectedHabitLogs > 0
      ? Math.min(100, Math.round((snapshot.completedHabitLogsCount / expectedHabitLogs) * 100))
      : 0;

  const byConfidence = {
    ON_TRACK: 0,
    AT_RISK: 0,
    OFF_TRACK: 0,
  };
  let activeGoals = 0;
  let achievedGoals = 0;
  for (const goal of snapshot.goals) {
    if (goal.status === "ACTIVE") {
      activeGoals += 1;
      byConfidence[goal.confidence] += 1;
    } else if (goal.status === "ACHIEVED") {
      achievedGoals += 1;
    }
  }

  return {
    period: {
      range: params.range,
      fromDate: params.fromDate,
      toDate: params.toDate,
      timezone: params.timezone,
    },
    tasks: {
      planned: nonCancelledTasks.length,
      completed: completedTasks,
      completionRate,
      overdue: overdueTasks,
    },
    calendar: {
      scheduledMinutes,
      completedMinutes,
      minutesByType,
    },
    habits: {
      activeCount: snapshot.activeHabitCount,
      completedLogsInPeriod: snapshot.completedHabitLogsCount,
      adherenceRate,
    },
    goals: {
      activeCount: activeGoals,
      achievedCount: achievedGoals,
      byConfidence,
    },
    projects: {
      activeCount: snapshot.projects.filter((p) => p.status === "ACTIVE").length,
      completedCount: snapshot.projects.filter((p) => p.status === "COMPLETED").length,
    },
  };
}

export class AnalyticsRepository implements AnalyticsRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async fetchUserSnapshot(
    userId: string,
    fromUtc: Date,
    toUtc: Date,
    fromLocalDate: string,
    toLocalDate: string,
  ): Promise<AnalyticsSnapshotData> {
    const [tasks, calendarEvents, activeHabitCount, completedHabitLogsCount, goals, projects] =
      await this.prisma.$transaction([
        this.prisma.task.findMany({
          where: {
            userId,
            deletedAt: null,
            OR: [
              { dueAt: { gte: fromUtc, lt: toUtc } },
              { completedAt: { gte: fromUtc, lt: toUtc } },
            ],
          },
          select: { status: true, dueAt: true, completedAt: true },
        }),
        this.prisma.calendarEvent.findMany({
          where: {
            userId,
            deletedAt: null,
            startAt: { lt: toUtc },
            endAt: { gt: fromUtc },
          },
          select: { eventType: true, status: true, startAt: true, endAt: true },
        }),
        this.prisma.habit.count({
          where: { userId, deletedAt: null, isArchived: false },
        }),
        this.prisma.habitLog.count({
          where: {
            userId,
            isCompleted: true,
            localDate: { gte: fromLocalDate, lte: toLocalDate },
          },
        }),
        this.prisma.goal.findMany({
          where: { userId, deletedAt: null },
          select: { status: true, confidence: true },
        }),
        this.prisma.project.findMany({
          where: { userId, deletedAt: null },
          select: { status: true },
        }),
      ]);

    return {
      tasks,
      calendarEvents,
      activeHabitCount,
      completedHabitLogsCount,
      goals,
      projects,
    };
  }
}

export function resolveAnalyticsPeriod(
  range: AnalyticsRange,
  timezone: string,
  fromDateOverride?: string,
  toDateOverride?: string,
): { fromDate: string; toDate: string; fromUtc: Date; toUtc: Date; dayCount: number } {
  const now = new Date();
  const toDate = toDateOverride ?? formatLocalDate(now, timezone);
  const daysBack = range === "90d" ? 89 : range === "30d" ? 29 : 6;
  const fromDate = fromDateOverride ?? addDaysToLocalDate(toDate, -daysBack);

  const fromUtc = getLocalDayBoundsUtc(timezone, new Date(`${fromDate}T12:00:00.000Z`)).startUtc;
  const toUtc = getLocalDayBoundsUtc(timezone, new Date(`${toDate}T12:00:00.000Z`)).endUtc;
  const dayCount = Math.max(
    1,
    Math.round(
      (new Date(`${toDate}T00:00:00Z`).getTime() - new Date(`${fromDate}T00:00:00Z`).getTime()) /
        86_400_000,
    ) + 1,
  );

  return { fromDate, toDate, fromUtc, toUtc, dayCount };
}
