import type {
  CreateHabitInput,
  HabitDto,
  HabitLogDto,
  ListHabitLogsQuery,
  ListHabitsQuery,
  UpdateHabitInput,
  UpsertHabitLogInput,
} from "@lifeos/shared";
import type { PrismaClient } from "@prisma/client";
import { computeHabitStats } from "./habits.streak.js";

export interface HabitListResult {
  items: HabitDto[];
  total: number;
}

export interface HabitExistingRecord {
  id: string;
  userId: string;
  frequencyType: "DAILY" | "SPECIFIC_DAYS" | "WEEKLY_COUNT";
  targetDaysOfWeek: number[];
  targetCountPerPeriod: number;
}

export interface HabitRepositoryPort {
  verifyGoalOwnership(goalId: string, userId: string): Promise<boolean>;
  create(userId: string, userLocalToday: string, input: CreateHabitInput): Promise<HabitDto>;
  list(userId: string, userLocalToday: string, query: ListHabitsQuery): Promise<HabitListResult>;
  findByIdForUser(
    habitId: string,
    userId: string,
    userLocalToday: string,
  ): Promise<HabitDto | null>;
  findExistingForUser(habitId: string, userId: string): Promise<HabitExistingRecord | null>;
  update(habitId: string, userLocalToday: string, input: UpdateHabitInput): Promise<HabitDto>;
  softDelete(habitId: string): Promise<void>;
  upsertLog(
    habitId: string,
    userId: string,
    localDate: string,
    input: UpsertHabitLogInput,
    isCompleted: boolean,
  ): Promise<HabitLogDto>;
  listLogs(habitId: string, userId: string, query: ListHabitLogsQuery): Promise<HabitLogDto[]>;
}

export class HabitRepository implements HabitRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async verifyGoalOwnership(goalId: string, userId: string): Promise<boolean> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId, deletedAt: null },
      select: { id: true },
    });
    return Boolean(goal);
  }

  async create(userId: string, userLocalToday: string, input: CreateHabitInput): Promise<HabitDto> {
    const habit = await this.prisma.habit.create({
      data: {
        userId,
        goalId: input.goalId ?? null,
        title: input.title,
        description: input.description ?? null,
        frequencyType: input.frequencyType,
        targetDaysOfWeek: input.targetDaysOfWeek,
        targetCountPerPeriod: input.targetCountPerPeriod,
        unit: input.unit ?? null,
        preferredWindow: input.preferredWindow,
      },
      include: {
        logs: { orderBy: { localDate: "desc" }, take: 365 },
      },
    });
    return this.mapHabit(habit, userLocalToday);
  }

  async list(
    userId: string,
    userLocalToday: string,
    query: ListHabitsQuery,
  ): Promise<HabitListResult> {
    const where = {
      userId,
      deletedAt: null,
      ...(query.includeArchived ? {} : { isArchived: false }),
      ...(query.goalId ? { goalId: query.goalId } : {}),
      ...(query.preferredWindow ? { preferredWindow: query.preferredWindow } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" as const } },
              { description: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.habit.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: {
          logs: { orderBy: { localDate: "desc" }, take: 365 },
        },
      }),
      this.prisma.habit.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.mapHabit(row, userLocalToday)),
      total,
    };
  }

  async findByIdForUser(
    habitId: string,
    userId: string,
    userLocalToday: string,
  ): Promise<HabitDto | null> {
    const habit = await this.prisma.habit.findFirst({
      where: { id: habitId, userId, deletedAt: null },
      include: {
        logs: { orderBy: { localDate: "desc" }, take: 365 },
      },
    });
    return habit ? this.mapHabit(habit, userLocalToday) : null;
  }

  async findExistingForUser(habitId: string, userId: string): Promise<HabitExistingRecord | null> {
    return this.prisma.habit.findFirst({
      where: { id: habitId, userId, deletedAt: null },
      select: {
        id: true,
        userId: true,
        frequencyType: true,
        targetDaysOfWeek: true,
        targetCountPerPeriod: true,
      },
    });
  }

  async update(
    habitId: string,
    userLocalToday: string,
    input: UpdateHabitInput,
  ): Promise<HabitDto> {
    const habit = await this.prisma.habit.update({
      where: { id: habitId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.frequencyType !== undefined ? { frequencyType: input.frequencyType } : {}),
        ...(input.targetDaysOfWeek !== undefined
          ? { targetDaysOfWeek: input.targetDaysOfWeek }
          : {}),
        ...(input.targetCountPerPeriod !== undefined
          ? { targetCountPerPeriod: input.targetCountPerPeriod }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.preferredWindow !== undefined ? { preferredWindow: input.preferredWindow } : {}),
        ...(input.goalId !== undefined ? { goalId: input.goalId } : {}),
        ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
      },
      include: {
        logs: { orderBy: { localDate: "desc" }, take: 365 },
      },
    });
    return this.mapHabit(habit, userLocalToday);
  }

  async softDelete(habitId: string): Promise<void> {
    await this.prisma.habit.update({
      where: { id: habitId },
      data: { deletedAt: new Date() },
    });
  }

  async upsertLog(
    habitId: string,
    userId: string,
    localDate: string,
    input: UpsertHabitLogInput,
    isCompleted: boolean,
  ): Promise<HabitLogDto> {
    const log = await this.prisma.habitLog.upsert({
      where: {
        habitId_localDate: { habitId, localDate },
      },
      update: {
        completedCount: input.completedCount,
        isCompleted,
        ...(input.note !== undefined ? { note: input.note } : {}),
        loggedAt: new Date(),
      },
      create: {
        habitId,
        userId,
        localDate,
        completedCount: input.completedCount,
        isCompleted,
        note: input.note ?? null,
      },
    });

    return {
      id: log.id,
      habitId: log.habitId,
      localDate: log.localDate,
      completedCount: log.completedCount,
      isCompleted: log.isCompleted,
      note: log.note,
      loggedAt: log.loggedAt.toISOString(),
    };
  }

  async listLogs(
    habitId: string,
    userId: string,
    query: ListHabitLogsQuery,
  ): Promise<HabitLogDto[]> {
    const rows = await this.prisma.habitLog.findMany({
      where: {
        habitId,
        userId,
        ...(query.fromDate || query.toDate
          ? {
              localDate: {
                ...(query.fromDate ? { gte: query.fromDate } : {}),
                ...(query.toDate ? { lte: query.toDate } : {}),
              },
            }
          : {}),
      },
      orderBy: { localDate: "desc" },
      take: 365,
    });

    return rows.map((log) => ({
      id: log.id,
      habitId: log.habitId,
      localDate: log.localDate,
      completedCount: log.completedCount,
      isCompleted: log.isCompleted,
      note: log.note,
      loggedAt: log.loggedAt.toISOString(),
    }));
  }

  private mapHabit(
    row: {
      id: string;
      userId: string;
      goalId: string | null;
      title: string;
      description: string | null;
      frequencyType: "DAILY" | "SPECIFIC_DAYS" | "WEEKLY_COUNT";
      targetDaysOfWeek: number[];
      targetCountPerPeriod: number;
      unit: string | null;
      preferredWindow: "MORNING" | "AFTERNOON" | "EVENING" | "ANYTIME";
      isArchived: boolean;
      createdAt: Date;
      updatedAt: Date;
      logs: Array<{
        localDate: string;
        completedCount: number;
        isCompleted: boolean;
      }>;
    },
    userLocalToday: string,
  ): HabitDto {
    return {
      id: row.id,
      userId: row.userId,
      goalId: row.goalId,
      title: row.title,
      description: row.description,
      frequencyType: row.frequencyType,
      targetDaysOfWeek: row.targetDaysOfWeek,
      targetCountPerPeriod: row.targetCountPerPeriod,
      unit: row.unit,
      preferredWindow: row.preferredWindow,
      isArchived: row.isArchived,
      stats: computeHabitStats({
        frequencyType: row.frequencyType,
        targetDaysOfWeek: row.targetDaysOfWeek,
        targetCountPerPeriod: row.targetCountPerPeriod,
        logs: row.logs,
        userLocalToday,
      }),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
