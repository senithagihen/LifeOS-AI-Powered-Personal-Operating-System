import type {
  CalendarEventDto,
  CreateCalendarEventInput,
  FindFreeSlotsQuery,
  FreeSlotDto,
  ListCalendarEventsQuery,
  UpdateCalendarEventInput,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError, ValidationError } from "../../utils/errors.js";
import type { CalendarEventListResult, CalendarRepositoryPort } from "./calendar.repository.js";
import { computeFreeSlots } from "./calendar.slots.js";

export class CalendarService {
  constructor(private readonly calendarRepo: CalendarRepositoryPort) {}

  async createEvent(
    actor: AuthenticatedUserContext,
    input: CreateCalendarEventInput,
  ): Promise<CalendarEventDto> {
    const linkCheck = await this.calendarRepo.verifyLinkedEntitiesOwnership(actor.userId, {
      taskId: input.taskId,
      projectId: input.projectId,
      habitId: input.habitId,
    });
    if (linkCheck.missingEntity) {
      throw new NotFoundError(`${linkCheck.missingEntity} not found`);
    }

    const startAt = new Date(input.startAt);
    const endAt = new Date(input.endAt);
    const conflicts =
      input.status === "CANCELLED"
        ? []
        : await this.calendarRepo.findOverlappingEvents(actor.userId, startAt, endAt);

    return this.calendarRepo.create(actor.userId, input, conflicts);
  }

  async listEvents(
    actor: AuthenticatedUserContext,
    query: ListCalendarEventsQuery,
  ): Promise<CalendarEventListResult> {
    return this.calendarRepo.list(actor.userId, query);
  }

  async getEventById(actor: AuthenticatedUserContext, eventId: string): Promise<CalendarEventDto> {
    const event = await this.calendarRepo.findByIdForUser(eventId, actor.userId);
    if (!event) {
      throw new NotFoundError("Calendar event not found");
    }
    return event;
  }

  async updateEvent(
    actor: AuthenticatedUserContext,
    eventId: string,
    input: UpdateCalendarEventInput,
  ): Promise<CalendarEventDto> {
    const existing = await this.calendarRepo.findExistingForUser(eventId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Calendar event not found");
    }

    const nextStart = input.startAt ? new Date(input.startAt) : existing.startAt;
    const nextEnd = input.endAt ? new Date(input.endAt) : existing.endAt;
    const nextAllDay = input.isAllDay ?? existing.isAllDay;

    if (nextEnd.getTime() <= nextStart.getTime()) {
      throw new ValidationError("endAt must be strictly after startAt", [
        { path: "endAt", message: "endAt must be strictly after startAt" },
      ]);
    }
    if (!nextAllDay && nextEnd.getTime() - nextStart.getTime() < 5 * 60 * 1000) {
      throw new ValidationError("Event duration must be at least 5 minutes", [
        { path: "endAt", message: "Event duration must be at least 5 minutes" },
      ]);
    }

    const linkCheck = await this.calendarRepo.verifyLinkedEntitiesOwnership(actor.userId, {
      taskId: input.taskId,
      projectId: input.projectId,
      habitId: input.habitId,
    });
    if (linkCheck.missingEntity) {
      throw new NotFoundError(`${linkCheck.missingEntity} not found`);
    }

    const conflicts =
      input.status === "CANCELLED"
        ? []
        : await this.calendarRepo.findOverlappingEvents(actor.userId, nextStart, nextEnd, eventId);

    return this.calendarRepo.update(eventId, input, conflicts);
  }

  async deleteEvent(actor: AuthenticatedUserContext, eventId: string): Promise<void> {
    const existing = await this.calendarRepo.findExistingForUser(eventId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Calendar event not found");
    }
    await this.calendarRepo.softDelete(eventId);
  }

  async findFreeSlots(
    actor: AuthenticatedUserContext,
    query: FindFreeSlotsQuery,
  ): Promise<FreeSlotDto[]> {
    const rangeStart = new Date(query.startAt);
    const rangeEnd = new Date(query.endAt);
    const busyBlocks = await this.calendarRepo.listBusyBlocksInRange(
      actor.userId,
      rangeStart,
      rangeEnd,
    );

    return computeFreeSlots({
      rangeStart,
      rangeEnd,
      busyBlocks,
      minDurationMinutes: query.minDurationMinutes,
    });
  }
}
