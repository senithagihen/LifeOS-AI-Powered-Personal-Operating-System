export interface StoredNoteChunk {
  id: string;
  userId: string;
  noteId: string;
  noteTitle: string;
  chunkIndex: number;
  headingPath: string | null;
  content: string;
  tokenCount: number;
  contentHash: string;
  folder: string | null;
  tagSlugs: string[];
  isArchived: boolean;
  embeddingModel: string;
  embeddingDim: number;
  embedding: number[];
}

export interface NoteChunkUpsertInput {
  chunkIndex: number;
  headingPath: string | null;
  content: string;
  tokenCount: number;
  contentHash: string;
  folder: string | null;
  tagSlugs: string[];
  isArchived: boolean;
  embeddingModel: string;
  embeddingDim: number;
  embedding: number[];
}

export interface NoteChunkSearchFilter {
  folder?: string;
  tagSlugs?: string[];
  includeArchived?: boolean;
  noteIds?: string[];
  limit?: number;
}

export interface NoteSourceForIndexing {
  id: string;
  userId: string;
  title: string;
  contentMarkdown: string;
  folder: string | null;
  tagSlugs: string[];
  isArchived: boolean;
}

export interface KnowledgeVectorStorePort {
  replaceNoteChunks(userId: string, noteId: string, chunks: NoteChunkUpsertInput[]): Promise<void>;
  deleteNoteChunks(userId: string, noteId: string): Promise<void>;
  findNoteChunkHashes(
    userId: string,
    noteId: string,
  ): Promise<
    Array<{ chunkIndex: number; contentHash: string; embeddingModel: string; embedding: number[] }>
  >;
  findCandidateChunks(userId: string, filter: NoteChunkSearchFilter): Promise<StoredNoteChunk[]>;
  fetchUserNotesForIndexing(userId: string, noteIds?: string[]): Promise<NoteSourceForIndexing[]>;
}
