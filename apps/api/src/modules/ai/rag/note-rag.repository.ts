import type { PrismaClient } from "@prisma/client";
import type {
  KnowledgeVectorStorePort,
  NoteChunkSearchFilter,
  NoteChunkUpsertInput,
  NoteSourceForIndexing,
  StoredNoteChunk,
} from "./vector-store.port.js";

export class NoteRagRepository implements KnowledgeVectorStorePort {
  constructor(private readonly prisma: PrismaClient) {}

  async replaceNoteChunks(
    userId: string,
    noteId: string,
    chunks: NoteChunkUpsertInput[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.noteChunk.deleteMany({
        where: { userId, noteId },
      });

      if (chunks.length > 0) {
        await tx.noteChunk.createMany({
          data: chunks.map((chunk) => ({
            userId,
            noteId,
            chunkIndex: chunk.chunkIndex,
            headingPath: chunk.headingPath,
            content: chunk.content,
            tokenCount: chunk.tokenCount,
            contentHash: chunk.contentHash,
            folder: chunk.folder,
            tagSlugs: chunk.tagSlugs,
            isArchived: chunk.isArchived,
            embeddingModel: chunk.embeddingModel,
            embeddingDim: chunk.embeddingDim,
            embedding: chunk.embedding,
          })),
        });
      }
    });
  }

  async deleteNoteChunks(userId: string, noteId: string): Promise<void> {
    await this.prisma.noteChunk.deleteMany({
      where: { userId, noteId },
    });
  }

  async findNoteChunkHashes(
    userId: string,
    noteId: string,
  ): Promise<
    Array<{ chunkIndex: number; contentHash: string; embeddingModel: string; embedding: number[] }>
  > {
    return this.prisma.noteChunk.findMany({
      where: { userId, noteId },
      select: {
        chunkIndex: true,
        contentHash: true,
        embeddingModel: true,
        embedding: true,
      },
      orderBy: { chunkIndex: "asc" },
    });
  }

  async findCandidateChunks(
    userId: string,
    filter: NoteChunkSearchFilter,
  ): Promise<StoredNoteChunk[]> {
    const rows = await this.prisma.noteChunk.findMany({
      where: {
        userId,
        ...(filter.includeArchived ? {} : { isArchived: false }),
        ...(filter.folder ? { folder: filter.folder } : {}),
        ...(filter.tagSlugs && filter.tagSlugs.length > 0
          ? { tagSlugs: { hasSome: filter.tagSlugs } }
          : {}),
        ...(filter.noteIds && filter.noteIds.length > 0 ? { noteId: { in: filter.noteIds } } : {}),
        note: {
          userId,
          deletedAt: null,
          ...(filter.includeArchived ? {} : { isArchived: false }),
        },
      },
      include: {
        note: {
          select: { title: true },
        },
      },
      take: filter.limit ?? 250,
      orderBy: { updatedAt: "desc" },
    });

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      noteId: row.noteId,
      noteTitle: row.note.title,
      chunkIndex: row.chunkIndex,
      headingPath: row.headingPath,
      content: row.content,
      tokenCount: row.tokenCount,
      contentHash: row.contentHash,
      folder: row.folder,
      tagSlugs: row.tagSlugs,
      isArchived: row.isArchived,
      embeddingModel: row.embeddingModel,
      embeddingDim: row.embeddingDim,
      embedding: row.embedding,
    }));
  }

  async fetchUserNotesForIndexing(
    userId: string,
    noteIds?: string[],
  ): Promise<NoteSourceForIndexing[]> {
    const rows = await this.prisma.note.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(noteIds && noteIds.length > 0 ? { id: { in: noteIds } } : {}),
      },
      include: {
        tagAssignments: {
          include: {
            tag: { select: { slug: true } },
          },
        },
      },
      take: 100,
      orderBy: { updatedAt: "desc" },
    });

    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      title: row.title,
      contentMarkdown: row.contentMarkdown,
      folder: row.folder,
      tagSlugs: row.tagAssignments.map((a) => a.tag.slug),
      isArchived: row.isArchived,
    }));
  }
}
