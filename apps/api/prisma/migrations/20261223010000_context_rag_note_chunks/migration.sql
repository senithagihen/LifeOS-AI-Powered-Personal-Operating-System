-- AlterTable: Add durable conversation summarization fields
ALTER TABLE "conversations"
  ADD COLUMN "summary" TEXT,
  ADD COLUMN "summary_updated_at" TIMESTAMPTZ(6);

-- CreateTable: Knowledge RAG document chunks with user-scoped metadata and vector storage
CREATE TABLE "note_chunks" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "note_id" UUID NOT NULL,
  "chunk_index" INTEGER NOT NULL,
  "heading_path" VARCHAR(255),
  "content" TEXT NOT NULL,
  "token_count" INTEGER NOT NULL,
  "content_hash" CHAR(64) NOT NULL,
  "folder" VARCHAR(120),
  "tag_slugs" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "is_archived" BOOLEAN NOT NULL DEFAULT false,
  "embedding_model" VARCHAR(80) NOT NULL,
  "embedding_dim" INTEGER NOT NULL,
  "embedding" DOUBLE PRECISION[] NOT NULL DEFAULT ARRAY[]::DOUBLE PRECISION[],
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "note_chunks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "note_chunks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "note_chunks_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "note_chunks_note_id_chunk_index_key" ON "note_chunks"("note_id", "chunk_index");
CREATE INDEX "note_chunks_user_id_is_archived_note_id_idx" ON "note_chunks"("user_id", "is_archived", "note_id");
CREATE INDEX "note_chunks_user_id_folder_idx" ON "note_chunks"("user_id", "folder");
