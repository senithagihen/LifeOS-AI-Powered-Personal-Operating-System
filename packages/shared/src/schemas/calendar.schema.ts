import { z } from "zod";
import {
  BooleanQueryParamSchema,
  IsoDateTimeSchema,
  PaginationQuerySchema,
  SortOrderSchema,
  UuidSchema,
} from "./common.schema.js";

export const CALENDAR_EVENT_TYPES = ["FOCUS", "MEETING", "PERSONAL", "HABIT", "BREAK"] as const;
export const CalendarEventTypeSchema = z.enum(CALENDAR_EVENT_TYPES);
export type CalendarEventType = z.infer<typeof CalendarEventTypeSchema>;

export const CALENDAR_EVENT_STATUSES = ["SCHEDULED", "COMPLETED", "MISSED", "CANCELLED"] as const;
export const CalendarEventStatusSchema = z.enum(CALENDAR_EVENT_STATUSES);
export type CalendarEventStatus = z.infer<typeof CalendarEventStatusSchema>;

export const CalendarEventIdParamsSchema = z.object({
  eventId: UuidSchema,
});
export type CalendarEventIdParams = z.infer<typeof CalendarEventIdParamsSchema>;

export const CreateCalendarEventSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(10_000).optional(),
    startAt: IsoDateTimeSchema,
    endAt: IsoDateTimeSchema,
    isAllDay: z.boolean().default(false),
    eventType: CalendarEventTypeSchema.default("FOCUS"),
    status: CalendarEventStatusSchema.default("SCHEDULED"),
    location: z.string().trim().max(255).optional(),
    taskId: UuidSchema.optional(),
    projectId: UuidSchema.optional(),
    habitId: UuidSchema.optional(),
  })
  .superRefine((data, ctx) => {
    const startMs = new Date(data.startAt).getTime();
    const endMs = new Date(data.endAt).getTime();
    if (endMs <= startMs) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "endAt must be strictly after startAt",
      });
    } else if (!data.isAllDay && endMs - startMs < 5 * 60 * 1000) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "Event duration must be at least 5 minutes",
      });
    }
  });
export type CreateCalendarEventInput = z.infer<typeof CreateCalendarEventSchema>;

export const UpdateCalendarEventSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(10_000).nullable().optional(),
    startAt: IsoDateTimeSchema.optional(),
    endAt: IsoDateTimeSchema.optional(),
    isAllDay: z.boolean().optional(),
    eventType: CalendarEventTypeSchema.optional(),
    status: CalendarEventStatusSchema.optional(),
    location: z.string().trim().max(255).nullable().optional(),
    taskId: UuidSchema.nullable().optional(),
    projectId: UuidSchema.nullable().optional(),
    habitId: UuidSchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.startAt && data.endAt) {
      const startMs = new Date(data.startAt).getTime();
      const endMs = new Date(data.endAt).getTime();
      if (endMs <= startMs) {
        ctx.addIssue({
          code: "custom",
          path: ["endAt"],
          message: "endAt must be strictly after startAt",
        });
      }
    }
  });
export type UpdateCalendarEventInput = z.infer<typeof UpdateCalendarEventSchema>;

export const ListCalendarEventsQuerySchema = PaginationQuerySchema.extend({
  startAt: IsoDateTimeSchema.optional(),
  endAt: IsoDateTimeSchema.optional(),
  eventType: CalendarEventTypeSchema.optional(),
  status: CalendarEventStatusSchema.optional(),
  taskId: UuidSchema.optional(),
  projectId: UuidSchema.optional(),
  sortOrder: SortOrderSchema.default("asc"),
});
export type ListCalendarEventsQuery = z.infer<typeof ListCalendarEventsQuerySchema>;

export const FindFreeSlotsQuerySchema = z
  .object({
    startAt: IsoDateTimeSchema,
    endAt: IsoDateTimeSchema,
    minDurationMinutes: z.coerce.number().int().min(5).max(480).default(30),
    respectWorkingHours: BooleanQueryParamSchema.default(true),
  })
  .superRefine((data, ctx) => {
    if (new Date(data.endAt).getTime() <= new Date(data.startAt).getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["endAt"],
        message: "endAt must be strictly after startAt",
      });
    }
  });
export type FindFreeSlotsQuery = z.infer<typeof FindFreeSlotsQuerySchema>;

export const CalendarConflictSchema = z.object({
  id: UuidSchema,
  title: z.string(),
  startAt: z.string(),
  endAt: z.string(),
});
export type CalendarConflict = z.infer<typeof CalendarConflictSchema>;

export const CalendarEventDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  taskId: UuidSchema.nullable(),
  projectId: UuidSchema.nullable(),
  habitId: UuidSchema.nullable(),
  title: z.string(),
  description: z.string().nullable(),
  startAt: z.string(),
  endAt: z.string(),
  isAllDay: z.boolean(),
  eventType: CalendarEventTypeSchema,
  status: CalendarEventStatusSchema,
  location: z.string().nullable(),
  conflicts: z.array(CalendarConflictSchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CalendarEventDto = z.infer<typeof CalendarEventDtoSchema>;

export const FreeSlotDtoSchema = z.object({
  startAt: z.string(),
  endAt: z.string(),
  durationMinutes: z.number().int().min(1),
});
export type FreeSlotDto = z.infer<typeof FreeSlotDtoSchema>;
