import {
  CreateNoteLinkSchema,
  CreateNoteSchema,
  CreateNoteTagSchema,
  ListNotesQuerySchema,
  NoteIdParamsSchema,
  NoteLinkParamsSchema,
  UpdateNoteSchema,
} from "@lifeos/shared";
import { Router, type RequestHandler } from "express";
import { validateRequest } from "../../middleware/validate-request.js";
import type { NotesController } from "./notes.controller.js";

export function createNotesRouter(
  controller: NotesController,
  requireAuth: RequestHandler[],
): Router {
  const router = Router();

  router.use(...requireAuth);

  router.get("/tags", controller.listTags);
  router.post("/tags", validateRequest({ body: CreateNoteTagSchema }), controller.createTag);

  router.get("/", validateRequest({ query: ListNotesQuerySchema }), controller.list);
  router.post("/", validateRequest({ body: CreateNoteSchema }), controller.create);
  router.get("/:noteId", validateRequest({ params: NoteIdParamsSchema }), controller.getById);
  router.patch(
    "/:noteId",
    validateRequest({ params: NoteIdParamsSchema, body: UpdateNoteSchema }),
    controller.update,
  );
  router.delete("/:noteId", validateRequest({ params: NoteIdParamsSchema }), controller.delete);
  router.post(
    "/:noteId/restore",
    validateRequest({ params: NoteIdParamsSchema }),
    controller.restore,
  );
  router.post(
    "/:noteId/links",
    validateRequest({ params: NoteIdParamsSchema, body: CreateNoteLinkSchema }),
    controller.createLink,
  );
  router.delete(
    "/:noteId/links/:linkId",
    validateRequest({ params: NoteLinkParamsSchema }),
    controller.deleteLink,
  );

  return router;
}
