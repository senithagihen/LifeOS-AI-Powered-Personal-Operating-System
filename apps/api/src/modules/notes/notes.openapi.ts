import {
  CreateNoteLinkSchema,
  CreateNoteSchema,
  CreateNoteTagSchema,
  ListNotesQuerySchema,
  NoteDtoSchema,
  NoteIdParamsSchema,
  NoteLinkDtoSchema,
  NoteLinkParamsSchema,
  NoteTagDtoSchema,
  UpdateNoteSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerNotesOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("Note", NoteDtoSchema);
  registry.registerSchema("NoteTag", NoteTagDtoSchema);
  registry.registerSchema("NoteLink", NoteLinkDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/notes",
    tags: ["Notes"],
    summary: "List and search authenticated user's notes",
    querySchema: ListNotesQuerySchema,
    responses: { 200: { description: "Paginated notes" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/notes",
    tags: ["Notes"],
    summary: "Create a Markdown note with optional normalized tags",
    bodySchema: CreateNoteSchema,
    responses: { 201: { description: "Note created", schema: NoteDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/notes/tags",
    tags: ["Notes"],
    summary: "List user's note tags",
    responses: { 200: { description: "Note tags list" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/notes/tags",
    tags: ["Notes"],
    summary: "Create or update a note tag",
    bodySchema: CreateNoteTagSchema,
    responses: { 201: { description: "Tag created", schema: NoteTagDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/notes/:noteId",
    tags: ["Notes"],
    summary: "Get note by ID",
    paramsSchema: NoteIdParamsSchema,
    responses: { 200: { description: "Note details", schema: NoteDtoSchema } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/notes/:noteId",
    tags: ["Notes"],
    summary: "Update a note and sync tags",
    paramsSchema: NoteIdParamsSchema,
    bodySchema: UpdateNoteSchema,
    responses: { 200: { description: "Note updated", schema: NoteDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/notes/:noteId",
    tags: ["Notes"],
    summary: "Soft-delete or permanently purge a note",
    paramsSchema: NoteIdParamsSchema,
    responses: { 204: { description: "Note deleted" } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/notes/:noteId/restore",
    tags: ["Notes"],
    summary: "Restore a soft-deleted note from Trash",
    paramsSchema: NoteIdParamsSchema,
    responses: { 200: { description: "Note restored", schema: NoteDtoSchema } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/notes/:noteId/links",
    tags: ["Notes"],
    summary: "Link a note to an owned Task, Project, or Goal",
    paramsSchema: NoteIdParamsSchema,
    bodySchema: CreateNoteLinkSchema,
    responses: { 201: { description: "Note link created", schema: NoteLinkDtoSchema } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/notes/:noteId/links/:linkId",
    tags: ["Notes"],
    summary: "Remove a note entity link",
    paramsSchema: NoteLinkParamsSchema,
    responses: { 204: { description: "Note link removed" } },
  });
}
