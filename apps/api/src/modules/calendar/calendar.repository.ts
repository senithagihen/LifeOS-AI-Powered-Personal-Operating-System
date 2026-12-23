import type {
  CalendarConflict,
  CalendarEventDto,
  CreateCalendarEventInput,
  ListCalendarEventsQuery,
  UpdateCalendarEventInput,
} from "@lifeos/shared";
import type { PrismaClient } from "@prisma/client";
import { findOverlappingConflicts } from "./calendar.slots.js";

export interface CalendarEventListResult {
  items: CalendarEventDto[];
  total: number;
}

export interface CalendarExistingRecord {
  id: string;
  userId: string;
  startAt: Date;
  endAt: Date;
  isAllDay: boolean;
}

export interface CalendarRepositoryPort {
  verifyLinkedEntitiesOwnership(
    userId: string,
    links: { taskId?: string | null; projectId?: string | null; habitId?: string | null },
  ): Promise<{ missingEntity?: "Task" | "Project" | "Habit" }>;
  findOverlappingEvents(
    userId: string,
    startAt: Date,
    endAt: Date,
    excludeEventId?: string,
  ): Promise<CalendarConflict[]>;
  listBusyBlocksInRange(
    userId: string,
    rangeStart: Date,
    rangeEnd: Date,
  ): Promise<Array<{ startAt: Date; endAt: Date }>>;
  create(
    userId: string,
    input: CreateCalendarEventInput,
    conflicts: CalendarConflict[],
  ): Promise<CalendarEventDto>;
  list(userId: string, query: ListCalendarEventsQuery): Promise<CalendarEventListResult>;
  findByIdForUser(eventId: string, userId: string): Promise<CalendarEventDto | null>;
  findExistingForUser(eventId: string, userId: string): Promise<CalendarExistingRecord | null>;
  update(
    eventId: string,
    input: UpdateCalendarEventInput,
    conflicts: CalendarConflict[],
  ): Promise<CalendarEventDto>;
  softDelete(eventId: string): Promise<void>;
}

export class CalendarRepository implements CalendarRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async verifyLinkedEntitiesOwnership(
    userId: string,
    links: { taskId?: string | null; projectId?: string | null; habitId?: string | null },
  ): Promise<{ missingEntity?: "Task" | "Project" | "Habit" }> {
    if (links.taskId) {
      const task = await this.prisma.task.findFirst({
        where: { id: links.taskId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!task) return { missingEntity: "Task" };
    }
    if (links.projectId) {
      const project = await this.prisma.project.findFirst({
        where: { id: links.projectId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!project) return { missingEntity: "Project" };
    }
    if (links.habitId) {
      const habit = await this.prisma.habit.findFirst({
        where: { id: links.habitId, userId, deletedAt: null },
        select: { id: true },
      });
      if (!habit) return { missingEntity: "Habit" };
    }
    return {};
  }

  async findOverlappingEvents(
    userId: string,
    startAt: Date,
    endAt: Date,
    excludeEventId?: string,
  ): Promise<CalendarConflict[]> {
    const overlapping = await this.prisma.calendarEvent.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { not: "CANCELLED" },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
        ...(excludeEventId ? { id: { not: excludeEventId } } : {}),
      },
      select: { id: true, title: true, startAt: true, endAt: true },
      orderBy: { startAt: "asc" },
    });

    return findOverlappingConflicts(startAt, endAt, overlapping, excludeEventId);
  }

  async listBusyBlocksInRange(
    userId: string,
    rangeStart: Date,
    rangeEnd: Date,
  ): Promise<Array<{ startAt: Date; endAt: Date }>> {
    return this.prisma.calendarEvent.findMany({
      where: {
        userId,
        deletedAt: null,
        status: { not: "CANCELLED" },
        startAt: { lt: rangeEnd },
        endAt: { gt: rangeStart },
      },
      select: { startAt: true, endAt: true },
      orderBy: { startAt: "asc" },
    });
  }

  async create(
    userId: string,
    input: CreateCalendarEventInput,
    conflicts: CalendarConflict[],
  ): Promise<CalendarEventDto> {
    const created = await this.prisma.calendarEvent.create({
      data: {
        userId,
        title: input.title,
        description: input.description ?? null,
        startAt: new Date(input.startAt),
        endAt: new Date(input.endAt),
        isAllDay: input.isAllDay,
        eventType: input.eventType,
        status: input.status,
        location: input.location ?? null,
        taskId: input.taskId ?? null,
        projectId: input.projectId ?? null,
        habitId: input.habitId ?? null,
      },
    });
    return this.mapEvent(created, conflicts);
  }

  async list(userId: string, query: ListCalendarEventsQuery): Promise<CalendarEventListResult> {
    const where = {
      userId,
      deletedAt: null,
      ...(query.startAt ? { endAt: { gt: new Date(query.startAt) } } : {}),
      ...(query.endAt ? { startAt: { lt: new Date(query.endAt) } } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.taskId ? { taskId: query.taskId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.calendarEvent.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { startAt: query.sortOrder },
      }),
      this.prisma.calendarEvent.count({ where }),
    ]);

    return {
      items: rows.map((row) =>
        this.mapEvent(
          row,
          row.status === "CANCELLED"
            ? []
            : findOverlappingConflicts(
                row.startAt,
                row.endAt,
                rows.filter((r) => r.status !== "CANCELLED"),
                row.id,
              ),
        ),
      ),
      total,
    };
  }

  async findByIdForUser(eventId: string, userId: string): Promise<CalendarEventDto | null> {
    const event = await this.prisma.calendarEvent.findFirst({
      where: { id: eventId, userId, deletedAt: null },
    });
    if (!event) {
      return null;
    }
    const conflicts =
      event.status === "CANCELLED"
        ? []
        : await this.findOverlappingEvents(userId, event.startAt, event.endAt, event.id);
    return this.mapEvent(event, conflicts);
  }

  async findExistingForUser(
    eventId: string,
    userId: string,
  ): Promise<CalendarExistingRecord | null> {
    return this.prisma.calendarEvent.findFirst({
      where: { id: eventId, userId, deletedAt: null },
      select: { id: true, userId: true, startAt: true, endAt: true, isAllDay: true },
    });
  }

  async update(
    eventId: string,
    input: UpdateCalendarEventInput,
    conflicts: CalendarConflict[],
  ): Promise<CalendarEventDto> {
    const updated = await this.prisma.calendarEvent.update({
      where: { id: eventId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.startAt !== undefined ? { startAt: new Date(input.startAt) } : {}),
        ...(input.endAt !== undefined ? { endAt: new Date(input.endAt) } : {}),
        ...(input.isAllDay !== undefined ? { isAllDay: input.isAllDay } : {}),
        ...(input.eventType !== undefined ? { eventType: input.eventType } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.taskId !== undefined ? { taskId: input.taskId } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...(input.habitId !== undefined ? { habitId: input.habitId } : {}),
      },
    });
    return this.mapEvent(updated, conflicts);
  }

  async softDelete(eventId: string): Promise<void> {
    await this.prisma.calendarEvent.update({
      where: { id: eventId },
      data: { deletedAt: new Date() },
    });
  }

  private mapEvent(
    row: {
      id: string;
      userId: string;
      taskId: string | null;
      projectId: string | null;
      habitId: string | null;
      title: string;
      description: string | null;
      startAt: Date;
      endAt: Date;
      isAllDay: boolean;
      eventType: "FOCUS" | "MEETING" | "PERSONAL" | "HABIT" | "BREAK";
      status: "SCHEDULED" | "COMPLETED" | "MISSED" | "CANCELLED";
      location: string | null;
      createdAt: Date;
      updatedAt: Date;
    },
    conflicts: CalendarConflict[],
  ): CalendarEventDto {
    return {
      id: row.id,
      userId: row.userId,
      taskId: row.taskId,
      projectId: row.projectId,
      habitId: row.habitId,
      title: row.title,
      description: row.description,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      isAllDay: row.isAllDay,
      eventType: row.eventType,
      status: row.status,
      location: row.location,
      conflicts,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
