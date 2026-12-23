import {
  CalendarEventDtoSchema,
  CalendarEventIdParamsSchema,
  CreateCalendarEventSchema,
  FindFreeSlotsQuerySchema,
  FreeSlotDtoSchema,
  ListCalendarEventsQuerySchema,
  UpdateCalendarEventSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerCalendarOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("CalendarEvent", CalendarEventDtoSchema);
  registry.registerSchema("FreeSlot", FreeSlotDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/calendar-events",
    tags: ["Calendar"],
    summary: "List authenticated user's calendar events with overlap detection",
    querySchema: ListCalendarEventsQuerySchema,
    responses: { 200: { description: "Paginated calendar events" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/calendar-events",
    tags: ["Calendar"],
    summary: "Create a calendar event or time block",
    bodySchema: CreateCalendarEventSchema,
    responses: { 201: { description: "Calendar event created", schema: CalendarEventDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/calendar-events/free-slots",
    tags: ["Calendar"],
    summary: "Find unscheduled free slots in a date/time window",
    querySchema: FindFreeSlotsQuerySchema,
    responses: { 200: { description: "Available free slots" } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/calendar-events/:eventId",
    tags: ["Calendar"],
    summary: "Get calendar event by ID",
    paramsSchema: CalendarEventIdParamsSchema,
    responses: { 200: { description: "Calendar event details", schema: CalendarEventDtoSchema } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/calendar-events/:eventId",
    tags: ["Calendar"],
    summary: "Update a calendar event",
    paramsSchema: CalendarEventIdParamsSchema,
    bodySchema: UpdateCalendarEventSchema,
    responses: { 200: { description: "Calendar event updated", schema: CalendarEventDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/calendar-events/:eventId",
    tags: ["Calendar"],
    summary: "Soft-delete a calendar event",
    paramsSchema: CalendarEventIdParamsSchema,
    responses: { 204: { description: "Calendar event deleted" } },
  });
}
