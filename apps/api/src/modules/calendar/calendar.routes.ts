import {
  CalendarEventIdParamsSchema,
  CreateCalendarEventSchema,
  FindFreeSlotsQuerySchema,
  ListCalendarEventsQuerySchema,
  UpdateCalendarEventSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { CalendarController } from "./calendar.controller.js";

export function createCalendarRouter(
  controller: CalendarController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get("/", validateRequest({ query: ListCalendarEventsQuerySchema }), controller.list);
  router.post("/", validateRequest({ body: CreateCalendarEventSchema }), controller.create);
  router.get(
    "/free-slots",
    validateRequest({ query: FindFreeSlotsQuerySchema }),
    controller.freeSlots,
  );
  router.get(
    "/:eventId",
    validateRequest({ params: CalendarEventIdParamsSchema }),
    controller.getById,
  );
  router.patch(
    "/:eventId",
    validateRequest({ params: CalendarEventIdParamsSchema, body: UpdateCalendarEventSchema }),
    controller.update,
  );
  router.delete(
    "/:eventId",
    validateRequest({ params: CalendarEventIdParamsSchema }),
    controller.delete,
  );

  return router;
}
