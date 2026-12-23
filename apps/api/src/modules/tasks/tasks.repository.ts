import type {
  BulkUpdateTasksInput,
  CreateTaskInput,
  ListTasksQuery,
  TaskDto,
  TaskStatus,
  UpdateTaskInput,
} from "@lifeos/shared";
import type { Prisma, PrismaClient } from "@prisma/client";
import { addDaysToLocalDate, getLocalDayBoundsUtc } from "../../utils/timezone.js";

export interface TaskListResult {
  items: TaskDto[];
  total: number;
}

export interface TaskParentCheck {
  id: string;
  userId: string;
  projectId: string | null;
  parentTaskId: string | null;
}

export interface TaskExistingRecord {
  id: string;
  userId: string;
  status: TaskStatus;
  completedAt: Date | null;
}

export interface TaskRepositoryPort {
  verifyProjectWriteAccess(projectId: string, userId: string): Promise<boolean>;
  findParentForUser(parentTaskId: string, userId: string): Promise<TaskParentCheck | null>;
  create(
    userId: string,
    input: CreateTaskInput,
    resolvedProjectId: string | null,
  ): Promise<TaskDto>;
  list(userId: string, userTimezone: string, query: ListTasksQuery): Promise<TaskListResult>;
  findByIdForUser(taskId: string, userId: string): Promise<TaskDto | null>;
  findExistingForUser(taskId: string, userId: string): Promise<TaskExistingRecord | null>;
  update(
    taskId: string,
    userId: string,
    input: UpdateTaskInput,
    completedAtUpdate: Date | null | undefined,
  ): Promise<TaskDto>;
  bulkUpdateForUser(userId: string, input: BulkUpdateTasksInput): Promise<{ updatedCount: number }>;
  softDeleteWithSubtasksAndUnlink(taskId: string, userId: string): Promise<void>;
}

function toIsoDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function parseDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export class TaskRepository implements TaskRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async verifyProjectWriteAccess(projectId: string, userId: string): Promise<boolean> {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        deletedAt: null,
        OR: [{ userId }, { members: { some: { userId, role: { in: ["OWNER", "EDITOR"] } } } }],
      },
      select: { id: true },
    });
    return Boolean(project);
  }

  async findParentForUser(parentTaskId: string, userId: string): Promise<TaskParentCheck | null> {
    return this.prisma.task.findFirst({
      where: { id: parentTaskId, userId, deletedAt: null },
      select: { id: true, userId: true, projectId: true, parentTaskId: true },
    });
  }

  async create(
    userId: string,
    input: CreateTaskInput,
    resolvedProjectId: string | null,
  ): Promise<TaskDto> {
    const task = await this.prisma.task.create({
      data: {
        userId,
        projectId: resolvedProjectId,
        parentTaskId: input.parentTaskId ?? null,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        scheduledDate: input.scheduledDate ? parseDateOnly(input.scheduledDate) : null,
        estimatedMinutes: input.estimatedMinutes ?? null,
        completedAt: input.status === "DONE" ? new Date() : null,
        tags: input.tags,
        sortOrder: input.sortOrder,
      },
      include: {
        subtasks: { where: { deletedAt: null }, select: { status: true } },
      },
    });

    return this.mapTask(task);
  }

  async list(userId: string, userTimezone: string, query: ListTasksQuery): Promise<TaskListResult> {
    const now = new Date();
    const { startUtc, endUtc, localDate } = getLocalDayBoundsUtc(userTimezone, now);
    const sevenDaysEnd = getLocalDayBoundsUtc(
      userTimezone,
      new Date(`${addDaysToLocalDate(localDate, 7)}T12:00:00.000Z`),
    ).endUtc;

    const where: Prisma.TaskWhereInput = {
      userId,
      deletedAt: null,
      ...(query.includeSubtasks ? {} : { parentTaskId: null }),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.tag ? { tags: { has: query.tag } } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" } },
              { description: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    if (query.view === "inbox") {
      where.projectId = null;
      where.dueAt = null;
      where.status = query.status ?? { in: ["TODO", "IN_PROGRESS"] };
    } else if (query.view === "today") {
      where.dueAt = { lt: endUtc };
      where.status = query.status ?? { in: ["TODO", "IN_PROGRESS"] };
    } else if (query.view === "upcoming") {
      where.dueAt = { gte: startUtc, lt: sevenDaysEnd };
      where.status = query.status ?? { in: ["TODO", "IN_PROGRESS"] };
    } else if (query.view === "completed") {
      where.status = "DONE";
    }

    if (query.overdue === true) {
      where.dueAt = { lt: now };
      where.status = { in: ["TODO", "IN_PROGRESS"] };
    }

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: {
          subtasks: { where: { deletedAt: null }, select: { status: true } },
        },
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.mapTask(row)),
      total,
    };
  }

  async findByIdForUser(taskId: string, userId: string): Promise<TaskDto | null> {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, userId, deletedAt: null },
      include: {
        subtasks: { where: { deletedAt: null }, select: { status: true } },
      },
    });
    return task ? this.mapTask(task) : null;
  }

  async findExistingForUser(taskId: string, userId: string): Promise<TaskExistingRecord | null> {
    return this.prisma.task.findFirst({
      where: { id: taskId, userId, deletedAt: null },
      select: { id: true, userId: true, status: true, completedAt: true },
    });
  }

  async update(
    taskId: string,
    userId: string,
    input: UpdateTaskInput,
    completedAtUpdate: Date | null | undefined,
  ): Promise<TaskDto> {
    const result = await this.prisma.task.updateMany({
      where: { id: taskId, userId, deletedAt: null },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.dueAt !== undefined ? { dueAt: input.dueAt ? new Date(input.dueAt) : null } : {}),
        ...(input.scheduledDate !== undefined
          ? { scheduledDate: input.scheduledDate ? parseDateOnly(input.scheduledDate) : null }
          : {}),
        ...(input.estimatedMinutes !== undefined
          ? { estimatedMinutes: input.estimatedMinutes }
          : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
        ...(completedAtUpdate !== undefined ? { completedAt: completedAtUpdate } : {}),
      },
    });

    if (result.count === 0) {
      throw new Error("Task not found during update");
    }

    const updated = await this.findByIdForUser(taskId, userId);
    if (!updated) {
      throw new Error("Task not found after update");
    }
    return updated;
  }

  async bulkUpdateForUser(
    userId: string,
    input: BulkUpdateTasksInput,
  ): Promise<{ updatedCount: number }> {
    return this.prisma.$transaction(async (tx) => {
      const owned = await tx.task.findMany({
        where: { id: { in: input.taskIds }, userId, deletedAt: null },
        select: { id: true },
      });

      if (owned.length !== input.taskIds.length) {
        return { updatedCount: -1 };
      }

      const completedAtPatch =
        input.status === undefined
          ? {}
          : input.status === "DONE"
            ? { completedAt: new Date() }
            : { completedAt: null };

      const updated = await tx.task.updateMany({
        where: { id: { in: input.taskIds }, userId, deletedAt: null },
        data: {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
          ...(input.dueAt !== undefined
            ? { dueAt: input.dueAt ? new Date(input.dueAt) : null }
            : {}),
          ...completedAtPatch,
        },
      });

      return { updatedCount: updated.count };
    });
  }

  async softDeleteWithSubtasksAndUnlink(taskId: string, userId: string): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const subtasks = await tx.task.findMany({
        where: { parentTaskId: taskId, userId, deletedAt: null },
        select: { id: true },
      });
      const affectedIds = [taskId, ...subtasks.map((s) => s.id)];

      await tx.task.updateMany({
        where: { id: { in: affectedIds }, userId, deletedAt: null },
        data: { deletedAt: now },
      });

      await tx.calendarEvent.updateMany({
        where: { taskId: { in: affectedIds }, userId, deletedAt: null },
        data: { taskId: null },
      });
    });
  }

  private mapTask(row: {
    id: string;
    userId: string;
    projectId: string | null;
    parentTaskId: string | null;
    title: string;
    description: string | null;
    status: "TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED";
    priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
    dueAt: Date | null;
    scheduledDate: Date | null;
    estimatedMinutes: number | null;
    completedAt: Date | null;
    tags: string[];
    sortOrder: number;
    createdAt: Date;
    updatedAt: Date;
    subtasks: Array<{ status: string }>;
  }): TaskDto {
    const activeSubtasks = row.subtasks.filter((s) => s.status !== "CANCELLED");
    const completedSubtasks = activeSubtasks.filter((s) => s.status === "DONE").length;

    return {
      id: row.id,
      userId: row.userId,
      projectId: row.projectId,
      parentTaskId: row.parentTaskId,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      dueAt: row.dueAt ? row.dueAt.toISOString() : null,
      scheduledDate: toIsoDateOnly(row.scheduledDate),
      estimatedMinutes: row.estimatedMinutes,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      tags: row.tags,
      sortOrder: row.sortOrder,
      subtaskStats: {
        total: activeSubtasks.length,
        completed: completedSubtasks,
      },
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
