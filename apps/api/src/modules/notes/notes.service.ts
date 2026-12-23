import type {
  CreateNoteInput,
  CreateNoteLinkInput,
  CreateNoteTagInput,
  ListNotesQuery,
  NoteDto,
  NoteLinkDto,
  NoteTagDto,
  UpdateNoteInput,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError } from "../../utils/errors.js";
import type { NoteListResult, NoteRepositoryPort } from "./notes.repository.js";

export interface NoteRagIndexerPort {
  indexNote(note: {
    id: string;
    userId: string;
    title: string;
    contentMarkdown: string;
    folder: string | null;
    tagSlugs: string[];
    isArchived: boolean;
  }): Promise<number>;
  removeNoteIndex(userId: string, noteId: string): Promise<void>;
}

export class NotesService {
  constructor(
    private readonly noteRepo: NoteRepositoryPort,
    private readonly ragIndexer?: NoteRagIndexerPort,
  ) {}

  private async safeIndexNote(note: NoteDto): Promise<void> {
    if (!this.ragIndexer) return;
    try {
      await this.ragIndexer.indexNote({
        id: note.id,
        userId: note.userId,
        title: note.title,
        contentMarkdown: note.contentMarkdown,
        folder: note.folder,
        tagSlugs: note.tags.map((t) => t.slug),
        isArchived: note.isArchived,
      });
    } catch {
      // Non-blocking: core Note CRUD continues cleanly even if embeddings are unavailable
    }
  }

  private async safeRemoveNoteIndex(userId: string, noteId: string): Promise<void> {
    if (!this.ragIndexer) return;
    try {
      await this.ragIndexer.removeNoteIndex(userId, noteId);
    } catch {
      // Non-blocking
    }
  }

  async createNote(actor: AuthenticatedUserContext, input: CreateNoteInput): Promise<NoteDto> {
    const created = await this.noteRepo.create(actor.userId, input);
    await this.safeIndexNote(created);
    return created;
  }

  async listNotes(actor: AuthenticatedUserContext, query: ListNotesQuery): Promise<NoteListResult> {
    return this.noteRepo.list(actor.userId, query);
  }

  async getNoteById(actor: AuthenticatedUserContext, noteId: string): Promise<NoteDto> {
    const note = await this.noteRepo.findByIdForUser(noteId, actor.userId, false);
    if (!note) {
      throw new NotFoundError("Note not found");
    }
    return note;
  }

  async updateNote(
    actor: AuthenticatedUserContext,
    noteId: string,
    input: UpdateNoteInput,
  ): Promise<NoteDto> {
    await this.getNoteById(actor, noteId);
    const updated = await this.noteRepo.update(noteId, actor.userId, input);
    await this.safeIndexNote(updated);
    return updated;
  }

  async deleteNote(
    actor: AuthenticatedUserContext,
    noteId: string,
    permanent = false,
  ): Promise<void> {
    const existing = await this.noteRepo.findByIdForUser(noteId, actor.userId, true);
    if (!existing) {
      throw new NotFoundError("Note not found");
    }
    if (permanent) {
      await this.noteRepo.hardDelete(noteId);
    } else {
      await this.noteRepo.softDelete(noteId);
    }
    await this.safeRemoveNoteIndex(actor.userId, noteId);
  }

  async restoreNote(actor: AuthenticatedUserContext, noteId: string): Promise<NoteDto> {
    const existing = await this.noteRepo.findByIdForUser(noteId, actor.userId, true);
    if (!existing) {
      throw new NotFoundError("Note not found");
    }
    const restored = await this.noteRepo.restore(noteId);
    await this.safeIndexNote(restored);
    return restored;
  }

  async listTags(actor: AuthenticatedUserContext): Promise<NoteTagDto[]> {
    return this.noteRepo.listTags(actor.userId);
  }

  async createTag(actor: AuthenticatedUserContext, input: CreateNoteTagInput): Promise<NoteTagDto> {
    return this.noteRepo.createTag(actor.userId, input);
  }

  async linkEntity(
    actor: AuthenticatedUserContext,
    noteId: string,
    input: CreateNoteLinkInput,
  ): Promise<NoteLinkDto> {
    await this.getNoteById(actor, noteId);
    const ownsTarget = await this.noteRepo.verifyTargetOwnership(
      actor.userId,
      input.targetType,
      input.targetId,
    );
    if (!ownsTarget) {
      throw new NotFoundError(`${input.targetType} not found`);
    }
    return this.noteRepo.createLink(actor.userId, noteId, input);
  }

  async unlinkEntity(
    actor: AuthenticatedUserContext,
    noteId: string,
    linkId: string,
  ): Promise<void> {
    await this.getNoteById(actor, noteId);
    const ownsLink = await this.noteRepo.findLinkByIdForUser(noteId, linkId, actor.userId);
    if (!ownsLink) {
      throw new NotFoundError("Note link not found");
    }
    await this.noteRepo.deleteLink(linkId);
  }
}
