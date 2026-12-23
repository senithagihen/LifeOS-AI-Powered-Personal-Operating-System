import type {
  CreateNoteInput,
  CreateNoteLinkInput,
  CreateNoteTagInput,
  ListNotesQuery,
  NoteIdParams,
  NoteLinkParams,
  UpdateNoteInput,
} from "@lifeos/shared";
import type { NextFunction, Request, Response } from "express";
import { sendNoContent, sendSuccess } from "../../utils/api-response.js";
import { getAuthenticatedContext } from "../../utils/authorization.js";
import { getValidatedBody, getValidatedParams, getValidatedQuery } from "../../utils/request.js";
import type { NotesService } from "./notes.service.js";

export class NotesController {
  constructor(private readonly notesService: NotesService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const query = getValidatedQuery<ListNotesQuery>(req);
      const result = await this.notesService.listNotes(actor, query);
      sendSuccess(res, req, result.items, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
      });
    } catch (error) {
      next(error);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<CreateNoteInput>(req);
      const note = await this.notesService.createNote(actor, body);
      sendSuccess(res, req, note, 201);
    } catch (error) {
      next(error);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { noteId } = getValidatedParams<NoteIdParams>(req);
      const note = await this.notesService.getNoteById(actor, noteId);
      sendSuccess(res, req, note, 200);
    } catch (error) {
      next(error);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { noteId } = getValidatedParams<NoteIdParams>(req);
      const body = getValidatedBody<UpdateNoteInput>(req);
      const note = await this.notesService.updateNote(actor, noteId, body);
      sendSuccess(res, req, note, 200);
    } catch (error) {
      next(error);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { noteId } = getValidatedParams<NoteIdParams>(req);
      const permanent = req.query.permanent === "true";
      await this.notesService.deleteNote(actor, noteId, permanent);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };

  restore = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { noteId } = getValidatedParams<NoteIdParams>(req);
      const note = await this.notesService.restoreNote(actor, noteId);
      sendSuccess(res, req, note, 200);
    } catch (error) {
      next(error);
    }
  };

  listTags = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const tags = await this.notesService.listTags(actor);
      sendSuccess(res, req, tags, 200);
    } catch (error) {
      next(error);
    }
  };

  createTag = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const body = getValidatedBody<CreateNoteTagInput>(req);
      const tag = await this.notesService.createTag(actor, body);
      sendSuccess(res, req, tag, 201);
    } catch (error) {
      next(error);
    }
  };

  createLink = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { noteId } = getValidatedParams<NoteIdParams>(req);
      const body = getValidatedBody<CreateNoteLinkInput>(req);
      const link = await this.notesService.linkEntity(actor, noteId, body);
      sendSuccess(res, req, link, 201);
    } catch (error) {
      next(error);
    }
  };

  deleteLink = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const actor = getAuthenticatedContext(req);
      const { noteId, linkId } = getValidatedParams<NoteLinkParams>(req);
      await this.notesService.unlinkEntity(actor, noteId, linkId);
      sendNoContent(res);
    } catch (error) {
      next(error);
    }
  };
}
