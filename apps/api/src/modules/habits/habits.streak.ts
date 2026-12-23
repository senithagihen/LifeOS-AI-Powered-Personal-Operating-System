import type { HabitFrequencyType, HabitStatsDto } from "@lifeos/shared";
import { addDaysToLocalDate } from "../../utils/timezone.js";
import { ValidationError } from "../../utils/errors.js";

export interface StreakLogEntry {
  localDate: string;
  completedCount: number;
  isCompleted: boolean;
}

const MAX_BACKFILL_DAYS = 7;

export function assertValidHabitLogDate(targetLocalDate: string, userLocalToday: string): void {
  if (targetLocalDate > userLocalToday) {
    throw new ValidationError("Cannot log habit completion for a future date", [
      { path: "localDate", message: "localDate cannot be in the future" },
    ]);
  }
  const earliestAllowed = addDaysToLocalDate(userLocalToday, -MAX_BACKFILL_DAYS);
  if (targetLocalDate < earliestAllowed) {
    throw new ValidationError(`Backfill is limited to the last ${MAX_BACKFILL_DAYS} days`, [
      { path: "localDate", message: `localDate cannot be older than ${earliestAllowed}` },
    ]);
  }
}

function getDayOfWeek(localDate: string): number {
  return new Date(`${localDate}T00:00:00.000Z`).getUTCDay();
}

function getWeekStart(localDate: string, weekStartsOn: number): string {
  const dow = getDayOfWeek(localDate);
  const diff = (dow - weekStartsOn + 7) % 7;
  return addDaysToLocalDate(localDate, -diff);
}

export function computeHabitStats(params: {
  frequencyType: HabitFrequencyType;
  targetDaysOfWeek: number[];
  targetCountPerPeriod: number;
  logs: StreakLogEntry[];
  userLocalToday: string;
  weekStartsOn?: number;
}): HabitStatsDto {
  const completedSet = new Set(params.logs.filter((l) => l.isCompleted).map((l) => l.localDate));
  const todayLog = params.logs.find((l) => l.localDate === params.userLocalToday);
  const completedToday = Boolean(todayLog?.isCompleted);
  const todayCount = todayLog?.completedCount ?? 0;

  let currentStreak = 0;
  let longestStreak = 0;

  if (params.frequencyType === "DAILY") {
    const startCursor = completedToday
      ? params.userLocalToday
      : addDaysToLocalDate(params.userLocalToday, -1);

    let cursor = startCursor;
    while (completedSet.has(cursor)) {
      currentStreak += 1;
      cursor = addDaysToLocalDate(cursor, -1);
    }

    const sortedCompleted = [...completedSet].sort();
    let run = 0;
    let prev: string | null = null;
    for (const d of sortedCompleted) {
      if (prev && addDaysToLocalDate(prev, 1) === d) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prev = d;
    }
  } else if (params.frequencyType === "SPECIFIC_DAYS") {
    const scheduledDays = new Set(params.targetDaysOfWeek);
    let cursor = params.userLocalToday;
    // Skip today if not yet completed today (do not break streak mid-day)
    if (!completedToday) {
      cursor = addDaysToLocalDate(cursor, -1);
    }
    for (let i = 0; i < 365 && scheduledDays.size > 0; i += 1) {
      if (scheduledDays.has(getDayOfWeek(cursor))) {
        if (completedSet.has(cursor)) {
          currentStreak += 1;
        } else {
          break;
        }
      }
      cursor = addDaysToLocalDate(cursor, -1);
    }

    // Longest streak across scheduled days in the last 365 days
    let run = 0;
    for (let offset = -365; offset <= 0; offset += 1) {
      const d = addDaysToLocalDate(params.userLocalToday, offset);
      if (!scheduledDays.has(getDayOfWeek(d))) {
        continue;
      }
      if (completedSet.has(d)) {
        run += 1;
        if (run > longestStreak) longestStreak = run;
      } else {
        run = 0;
      }
    }
  } else {
    // WEEKLY_COUNT
    const weekStartDay = params.weekStartsOn ?? 1;
    const weekCounts = new Map<string, number>();
    for (const log of params.logs) {
      if (!log.isCompleted) continue;
      const ws = getWeekStart(log.localDate, weekStartDay);
      weekCounts.set(ws, (weekCounts.get(ws) ?? 0) + 1);
    }

    const thisWeekStart = getWeekStart(params.userLocalToday, weekStartDay);
    let weekCursor =
      (weekCounts.get(thisWeekStart) ?? 0) >= params.targetCountPerPeriod
        ? thisWeekStart
        : addDaysToLocalDate(thisWeekStart, -7);

    while ((weekCounts.get(weekCursor) ?? 0) >= params.targetCountPerPeriod) {
      currentStreak += 1;
      weekCursor = addDaysToLocalDate(weekCursor, -7);
    }

    const qualifyingWeeks = [...weekCounts.entries()]
      .filter(([, count]) => count >= params.targetCountPerPeriod)
      .map(([ws]) => ws)
      .sort();

    let run = 0;
    let prevWeek: string | null = null;
    for (const ws of qualifyingWeeks) {
      if (prevWeek && addDaysToLocalDate(prevWeek, 7) === ws) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prevWeek = ws;
    }
  }

  // 30-day adherence rate
  let expected30d = 0;
  let completed30d = 0;
  const scheduledSet = new Set(params.targetDaysOfWeek);

  for (let offset = -29; offset <= 0; offset += 1) {
    const d = addDaysToLocalDate(params.userLocalToday, offset);
    if (params.frequencyType === "DAILY") {
      expected30d += 1;
      if (completedSet.has(d)) completed30d += 1;
    } else if (params.frequencyType === "SPECIFIC_DAYS") {
      if (scheduledSet.has(getDayOfWeek(d))) {
        expected30d += 1;
        if (completedSet.has(d)) completed30d += 1;
      }
    } else {
      if (completedSet.has(d)) completed30d += 1;
    }
  }

  const completionRate30d =
    params.frequencyType === "WEEKLY_COUNT"
      ? Math.min(
          100,
          Math.round((completed30d / Math.max(1, params.targetCountPerPeriod * 4)) * 100),
        )
      : expected30d > 0
        ? Math.round((completed30d / expected30d) * 100)
        : 0;

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    completionRate30d,
    completedToday,
    todayCount,
  };
}
