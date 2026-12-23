import type {
  CreateGoalCheckInInput,
  CreateGoalInput,
  GoalCheckInDto,
  GoalDto,
  ListGoalsQuery,
  UpdateGoalInput,
} from "@lifeos/shared";
import type { PrismaClient } from "@prisma/client";
import { computeProjectProgress } from "../projects/projects.repository.js";

export interface GoalListResult {
  items: GoalDto[];
  total: number;
}

export interface GoalExistingRecord {
  id: string;
  userId: string;
  metricType: "BOOLEAN" | "NUMERIC" | "PROJECT_ROLLUP";
  startValue: number | null;
  targetValue: number | null;
  currentValue: number | null;
}

export interface GoalRepositoryPort {
  create(userId: string, input: CreateGoalInput): Promise<GoalDto>;
  list(userId: string, query: ListGoalsQuery): Promise<GoalListResult>;
  findByIdForUser(goalId: string, userId: string): Promise<GoalDto | null>;
  findExistingForUser(goalId: string, userId: string): Promise<GoalExistingRecord | null>;
  update(goalId: string, input: UpdateGoalInput): Promise<GoalDto>;
  softDelete(goalId: string): Promise<void>;
  createCheckInTransaction(
    goalId: string,
    userId: string,
    localDate: string,
    input: CreateGoalCheckInInput,
  ): Promise<GoalCheckInDto>;
}

function toNumber(val: { toNumber(): number } | number | null): number | null {
  if (val === null) return null;
  return typeof val === "number" ? val : val.toNumber();
}

function toIsoDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function parseDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function computeGoalProgress(params: {
  metricType: "BOOLEAN" | "NUMERIC" | "PROJECT_ROLLUP";
  status: "ACTIVE" | "ACHIEVED" | "ABANDONED";
  startValue: number | null;
  targetValue: number | null;
  currentValue: number | null;
  projects: Array<{
    tasks: Array<{ status: string }>;
    milestones: Array<{ isCompleted: boolean }>;
  }>;
}): number {
  if (params.metricType === "BOOLEAN") {
    return params.status === "ACHIEVED" ? 100 : 0;
  }

  if (params.metricType === "NUMERIC") {
    const start = params.startValue ?? 0;
    const target = params.targetValue;
    const current = params.currentValue ?? start;
    if (target === null || target === start) {
      return 0;
    }
    const raw = ((current - start) / (target - start)) * 100;
    return Math.max(0, Math.min(100, Math.round(raw)));
  }

  if (params.projects.length === 0) {
    return 0;
  }

  const totalPct = params.projects.reduce(
    (sum, proj) => sum + computeProjectProgress(proj.tasks, proj.milestones).percentage,
    0,
  );
  return Math.round(totalPct / params.projects.length);
}

export class GoalRepository implements GoalRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(userId: string, input: CreateGoalInput): Promise<GoalDto> {
    const goal = await this.prisma.goal.create({
      data: {
        userId,
        title: input.title,
        motivation: input.motivation ?? null,
        category: input.category,
        timeframe: input.timeframe,
        targetDate: input.targetDate ? parseDateOnly(input.targetDate) : null,
        metricType: input.metricType,
        startValue: input.startValue ?? null,
        targetValue: input.targetValue ?? null,
        currentValue: input.currentValue ?? null,
        unit: input.unit ?? null,
        confidence: input.confidence,
      },
      include: this.goalIncludes(),
    });

    return this.mapGoal(goal);
  }

  async list(userId: string, query: ListGoalsQuery): Promise<GoalListResult> {
    const where = {
      userId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.timeframe ? { timeframe: query.timeframe } : {}),
      ...(query.confidence ? { confidence: query.confidence } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" as const } },
              { motivation: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.goal.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: this.goalIncludes(),
      }),
      this.prisma.goal.count({ where }),
    ]);

    return { items: rows.map((row) => this.mapGoal(row)), total };
  }

  async findByIdForUser(goalId: string, userId: string): Promise<GoalDto | null> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId, deletedAt: null },
      include: this.goalIncludes(),
    });
    return goal ? this.mapGoal(goal) : null;
  }

  async findExistingForUser(goalId: string, userId: string): Promise<GoalExistingRecord | null> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId, deletedAt: null },
      select: {
        id: true,
        userId: true,
        metricType: true,
        startValue: true,
        targetValue: true,
        currentValue: true,
      },
    });
    if (!goal) {
      return null;
    }
    return {
      id: goal.id,
      userId: goal.userId,
      metricType: goal.metricType,
      startValue: toNumber(goal.startValue),
      targetValue: toNumber(goal.targetValue),
      currentValue: toNumber(goal.currentValue),
    };
  }

  async update(goalId: string, input: UpdateGoalInput): Promise<GoalDto> {
    const goal = await this.prisma.goal.update({
      where: { id: goalId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.motivation !== undefined ? { motivation: input.motivation } : {}),
        ...(input.category !== undefined ? { category: input.category } : {}),
        ...(input.timeframe !== undefined ? { timeframe: input.timeframe } : {}),
        ...(input.targetDate !== undefined
          ? { targetDate: input.targetDate ? parseDateOnly(input.targetDate) : null }
          : {}),
        ...(input.metricType !== undefined ? { metricType: input.metricType } : {}),
        ...(input.startValue !== undefined ? { startValue: input.startValue } : {}),
        ...(input.targetValue !== undefined ? { targetValue: input.targetValue } : {}),
        ...(input.currentValue !== undefined ? { currentValue: input.currentValue } : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.confidence !== undefined ? { confidence: input.confidence } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: this.goalIncludes(),
    });
    return this.mapGoal(goal);
  }

  async softDelete(goalId: string): Promise<void> {
    await this.prisma.goal.update({
      where: { id: goalId },
      data: { deletedAt: new Date() },
    });
  }

  async createCheckInTransaction(
    goalId: string,
    userId: string,
    localDate: string,
    input: CreateGoalCheckInInput,
  ): Promise<GoalCheckInDto> {
    return this.prisma.$transaction(async (tx) => {
      const checkIn = await tx.goalCheckIn.create({
        data: {
          goalId,
          userId,
          confidence: input.confidence,
          recordedValue: input.recordedValue ?? null,
          note: input.note,
          localDate,
        },
      });

      await tx.goal.update({
        where: { id: goalId },
        data: {
          confidence: input.confidence,
          ...(input.recordedValue !== undefined ? { currentValue: input.recordedValue } : {}),
        },
      });

      return {
        id: checkIn.id,
        goalId: checkIn.goalId,
        confidence: checkIn.confidence,
        recordedValue: toNumber(checkIn.recordedValue),
        note: checkIn.note,
        localDate: checkIn.localDate,
        createdAt: checkIn.createdAt.toISOString(),
      };
    });
  }

  private goalIncludes() {
    return {
      checkIns: { orderBy: { createdAt: "desc" as const }, take: 20 },
      projects: {
        where: { deletedAt: null },
        select: {
          tasks: { where: { deletedAt: null }, select: { status: true } },
          milestones: { select: { isCompleted: true } },
        },
      },
      habits: { where: { deletedAt: null }, select: { id: true } },
    };
  }

  private mapGoal(row: {
    id: string;
    userId: string;
    title: string;
    motivation: string | null;
    category: "CAREER" | "HEALTH" | "LEARNING" | "FINANCE" | "PERSONAL";
    timeframe: "QUARTERLY" | "ANNUAL" | "CUSTOM";
    targetDate: Date | null;
    metricType: "BOOLEAN" | "NUMERIC" | "PROJECT_ROLLUP";
    startValue: { toNumber(): number } | number | null;
    targetValue: { toNumber(): number } | number | null;
    currentValue: { toNumber(): number } | number | null;
    unit: string | null;
    confidence: "ON_TRACK" | "AT_RISK" | "OFF_TRACK";
    status: "ACTIVE" | "ACHIEVED" | "ABANDONED";
    createdAt: Date;
    updatedAt: Date;
    checkIns: Array<{
      id: string;
      goalId: string;
      confidence: "ON_TRACK" | "AT_RISK" | "OFF_TRACK";
      recordedValue: { toNumber(): number } | number | null;
      note: string;
      localDate: string;
      createdAt: Date;
    }>;
    projects: Array<{
      tasks: Array<{ status: string }>;
      milestones: Array<{ isCompleted: boolean }>;
    }>;
    habits: Array<{ id: string }>;
  }): GoalDto {
    const startValue = toNumber(row.startValue);
    const targetValue = toNumber(row.targetValue);
    const currentValue = toNumber(row.currentValue);

    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      motivation: row.motivation,
      category: row.category,
      timeframe: row.timeframe,
      targetDate: toIsoDateOnly(row.targetDate),
      metricType: row.metricType,
      startValue,
      targetValue,
      currentValue,
      unit: row.unit,
      confidence: row.confidence,
      status: row.status,
      progressPercentage: computeGoalProgress({
        metricType: row.metricType,
        status: row.status,
        startValue,
        targetValue,
        currentValue,
        projects: row.projects,
      }),
      linkedProjectCount: row.projects.length,
      linkedHabitCount: row.habits.length,
      checkIns: row.checkIns.map((ci) => ({
        id: ci.id,
        goalId: ci.goalId,
        confidence: ci.confidence,
        recordedValue: toNumber(ci.recordedValue),
        note: ci.note,
        localDate: ci.localDate,
        createdAt: ci.createdAt.toISOString(),
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
