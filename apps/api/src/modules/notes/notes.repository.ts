import type {
  CreateNoteInput,
  CreateNoteLinkInput,
  CreateNoteTagInput,
  ListNotesQuery,
  NoteDto,
  NoteLinkDto,
  NoteLinkTargetType,
  NoteTagDto,
  UpdateNoteInput,
} from "@lifeos/shared";
import type { Prisma, PrismaClient } from "@prisma/client";

export interface NoteListResult {
  items: NoteDto[];
  total: number;
}

export interface NoteRepositoryPort {
  create(userId: string, input: CreateNoteInput): Promise<NoteDto>;
  list(userId: string, query: ListNotesQuery): Promise<NoteListResult>;
  findByIdForUser(
    noteId: string,
    userId: string,
    includeDeleted?: boolean,
  ): Promise<NoteDto | null>;
  update(noteId: string, userId: string, input: UpdateNoteInput): Promise<NoteDto>;
  softDelete(noteId: string): Promise<void>;
  restore(noteId: string): Promise<NoteDto>;
  hardDelete(noteId: string): Promise<void>;
  listTags(userId: string): Promise<NoteTagDto[]>;
  createTag(userId: string, input: CreateNoteTagInput): Promise<NoteTagDto>;
  verifyTargetOwnership(
    userId: string,
    targetType: NoteLinkTargetType,
    targetId: string,
  ): Promise<boolean>;
  createLink(userId: string, noteId: string, input: CreateNoteLinkInput): Promise<NoteLinkDto>;
  findLinkByIdForUser(noteId: string, linkId: string, userId: string): Promise<boolean>;
  deleteLink(linkId: string): Promise<void>;
}

export function slugifyTag(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export class NoteRepository implements NoteRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async create(userId: string, input: CreateNoteInput): Promise<NoteDto> {
    return this.prisma.$transaction(async (tx) => {
      const note = await tx.note.create({
        data: {
          userId,
          title: input.title,
          contentMarkdown: input.contentMarkdown,
          folder: input.folder ?? null,
          isPinned: input.isPinned,
        },
      });

      if (input.tags.length > 0) {
        await this.syncTagsTx(tx, userId, note.id, input.tags);
      }

      const full = await tx.note.findUniqueOrThrow({
        where: { id: note.id },
        include: this.noteIncludes(),
      });
      return this.mapNote(full);
    });
  }

  async list(userId: string, query: ListNotesQuery): Promise<NoteListResult> {
    const where: Prisma.NoteWhereInput = {
      userId,
      ...(query.includeDeleted ? {} : { deletedAt: null }),
      ...(query.isPinned !== undefined ? { isPinned: query.isPinned } : {}),
      ...(query.folder ? { folder: query.folder } : {}),
      ...(query.isArchived !== undefined ? { isArchived: query.isArchived } : {}),
      ...(query.tag
        ? {
            tagAssignments: {
              some: {
                tag: {
                  OR: [
                    { slug: slugifyTag(query.tag) },
                    { name: { equals: query.tag, mode: "insensitive" } },
                  ],
                },
              },
            },
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" } },
              { contentMarkdown: { contains: query.search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.note.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: [{ isPinned: "desc" }, { [query.sortBy]: query.sortOrder }],
        include: this.noteIncludes(),
      }),
      this.prisma.note.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.mapNote(row)),
      total,
    };
  }

  async findByIdForUser(
    noteId: string,
    userId: string,
    includeDeleted = false,
  ): Promise<NoteDto | null> {
    const note = await this.prisma.note.findFirst({
      where: {
        id: noteId,
        userId,
        ...(includeDeleted ? {} : { deletedAt: null }),
      },
      include: this.noteIncludes(),
    });
    return note ? this.mapNote(note) : null;
  }

  async update(noteId: string, userId: string, input: UpdateNoteInput): Promise<NoteDto> {
    return this.prisma.$transaction(async (tx) => {
      await tx.note.update({
        where: { id: noteId },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.contentMarkdown !== undefined
            ? { contentMarkdown: input.contentMarkdown }
            : {}),
          ...(input.folder !== undefined ? { folder: input.folder } : {}),
          ...(input.isPinned !== undefined ? { isPinned: input.isPinned } : {}),
          ...(input.isArchived !== undefined ? { isArchived: input.isArchived } : {}),
        },
      });

      if (input.tags !== undefined) {
        await tx.noteTagAssignment.deleteMany({ where: { noteId, userId } });
        if (input.tags.length > 0) {
          await this.syncTagsTx(tx, userId, noteId, input.tags);
        }
      }

      const full = await tx.note.findUniqueOrThrow({
        where: { id: noteId },
        include: this.noteIncludes(),
      });
      return this.mapNote(full);
    });
  }

  async softDelete(noteId: string): Promise<void> {
    await this.prisma.note.update({
      where: { id: noteId },
      data: { deletedAt: new Date() },
    });
  }

  async restore(noteId: string): Promise<NoteDto> {
    const restored = await this.prisma.note.update({
      where: { id: noteId },
      data: { deletedAt: null },
      include: this.noteIncludes(),
    });
    return this.mapNote(restored);
  }

  async hardDelete(noteId: string): Promise<void> {
    await this.prisma.note.delete({ where: { id: noteId } });
  }

  async listTags(userId: string): Promise<NoteTagDto[]> {
    const tags = await this.prisma.noteTag.findMany({
      where: { userId },
      orderBy: { name: "asc" },
    });
    return tags.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      colorHex: t.colorHex,
    }));
  }

  async createTag(userId: string, input: CreateNoteTagInput): Promise<NoteTagDto> {
    const slug = slugifyTag(input.name);
    const tag = await this.prisma.noteTag.upsert({
      where: { userId_slug: { userId, slug } },
      update: {
        name: input.name,
        ...(input.colorHex !== undefined ? { colorHex: input.colorHex } : {}),
      },
      create: {
        userId,
        name: input.name,
        slug,
        colorHex: input.colorHex ?? null,
      },
    });
    return {
      id: tag.id,
      name: tag.name,
      slug: tag.slug,
      colorHex: tag.colorHex,
    };
  }

  async verifyTargetOwnership(
    userId: string,
    targetType: NoteLinkTargetType,
    targetId: string,
  ): Promise<boolean> {
    if (targetType === "TASK") {
      const row = await this.prisma.task.findFirst({
        where: { id: targetId, userId, deletedAt: null },
        select: { id: true },
      });
      return Boolean(row);
    }
    if (targetType === "PROJECT") {
      const row = await this.prisma.project.findFirst({
        where: { id: targetId, userId, deletedAt: null },
        select: { id: true },
      });
      return Boolean(row);
    }
    const row = await this.prisma.goal.findFirst({
      where: { id: targetId, userId, deletedAt: null },
      select: { id: true },
    });
    return Boolean(row);
  }

  async createLink(
    userId: string,
    noteId: string,
    input: CreateNoteLinkInput,
  ): Promise<NoteLinkDto> {
    const link = await this.prisma.noteLink.create({
      data: {
        userId,
        noteId,
        targetType: input.targetType,
        taskId: input.targetType === "TASK" ? input.targetId : null,
        projectId: input.targetType === "PROJECT" ? input.targetId : null,
        goalId: input.targetType === "GOAL" ? input.targetId : null,
      },
    });

    return {
      id: link.id,
      noteId: link.noteId,
      targetType: link.targetType,
      targetId: input.targetId,
      createdAt: link.createdAt.toISOString(),
    };
  }

  async findLinkByIdForUser(noteId: string, linkId: string, userId: string): Promise<boolean> {
    const link = await this.prisma.noteLink.findFirst({
      where: { id: linkId, noteId, userId },
      select: { id: true },
    });
    return Boolean(link);
  }

  async deleteLink(linkId: string): Promise<void> {
    await this.prisma.noteLink.delete({ where: { id: linkId } });
  }

  private async syncTagsTx(
    tx: Prisma.TransactionClient,
    userId: string,
    noteId: string,
    tagNames: string[],
  ): Promise<void> {
    const seenSlugs = new Set<string>();
    for (const rawName of tagNames) {
      const slug = slugifyTag(rawName);
      if (!slug || seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      const tag = await tx.noteTag.upsert({
        where: { userId_slug: { userId, slug } },
        update: {},
        create: { userId, name: rawName.trim(), slug },
      });

      await tx.noteTagAssignment.create({
        data: { noteId, tagId: tag.id, userId },
      });
    }
  }

  private noteIncludes() {
    return {
      tagAssignments: { include: { tag: true } },
      links: true,
    };
  }

  private mapNote(row: {
    id: string;
    userId: string;
    title: string;
    contentMarkdown: string;
    folder: string | null;
    isPinned: boolean;
    isArchived: boolean;
    deletedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    tagAssignments: Array<{
      tag: { id: string; name: string; slug: string; colorHex: string | null };
    }>;
    links: Array<{
      id: string;
      noteId: string;
      targetType: NoteLinkTargetType;
      taskId: string | null;
      projectId: string | null;
      goalId: string | null;
      createdAt: Date;
    }>;
  }): NoteDto {
    return {
      id: row.id,
      userId: row.userId,
      title: row.title,
      contentMarkdown: row.contentMarkdown,
      folder: row.folder,
      isPinned: row.isPinned,
      isArchived: row.isArchived,
      deletedAt: row.deletedAt ? row.deletedAt.toISOString() : null,
      tags: row.tagAssignments.map((a) => ({
        id: a.tag.id,
        name: a.tag.name,
        slug: a.tag.slug,
        colorHex: a.tag.colorHex,
      })),
      links: row.links.map((l) => ({
        id: l.id,
        noteId: l.noteId,
        targetType: l.targetType,
        targetId: l.taskId ?? l.projectId ?? l.goalId ?? "",
        createdAt: l.createdAt.toISOString(),
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
