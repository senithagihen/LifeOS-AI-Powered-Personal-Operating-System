import { z } from "zod";
import {
  BooleanQueryParamSchema,
  HexColorSchema,
  PaginationQuerySchema,
  SortOrderSchema,
  UuidSchema,
} from "./common.schema.js";

export const NOTE_LINK_TARGET_TYPES = ["TASK", "PROJECT", "GOAL"] as const;
export const NoteLinkTargetTypeSchema = z.enum(NOTE_LINK_TARGET_TYPES);
export type NoteLinkTargetType = z.infer<typeof NoteLinkTargetTypeSchema>;

export const NoteIdParamsSchema = z.object({
  noteId: UuidSchema,
});
export type NoteIdParams = z.infer<typeof NoteIdParamsSchema>;

export const NoteLinkParamsSchema = z.object({
  noteId: UuidSchema,
  linkId: UuidSchema,
});
export type NoteLinkParams = z.infer<typeof NoteLinkParamsSchema>;

export const CreateNoteSchema = z.object({
  title: z.string().trim().min(1).max(255),
  contentMarkdown: z.string().max(100_000).default(""),
  folder: z.string().trim().min(1).max(120).optional(),
  isPinned: z.boolean().default(false),
  tags: z.array(z.string().trim().min(1).max(64)).max(25).default([]),
});
export type CreateNoteInput = z.infer<typeof CreateNoteSchema>;

export const UpdateNoteSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  contentMarkdown: z.string().max(100_000).optional(),
  folder: z.string().trim().min(1).max(120).nullable().optional(),
  isPinned: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(64)).max(25).optional(),
});
export type UpdateNoteInput = z.infer<typeof UpdateNoteSchema>;

export const ListNotesQuerySchema = PaginationQuerySchema.extend({
  search: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(64).optional(),
  folder: z.string().trim().max(120).optional(),
  isPinned: BooleanQueryParamSchema.optional(),
  isArchived: BooleanQueryParamSchema.default(false),
  includeDeleted: BooleanQueryParamSchema.default(false),
  sortBy: z.enum(["updatedAt", "createdAt", "title"]).default("updatedAt"),
  sortOrder: SortOrderSchema.default("desc"),
});
export type ListNotesQuery = z.infer<typeof ListNotesQuerySchema>;

export const CreateNoteTagSchema = z.object({
  name: z.string().trim().min(1).max(64),
  colorHex: HexColorSchema.optional(),
});
export type CreateNoteTagInput = z.infer<typeof CreateNoteTagSchema>;

export const CreateNoteLinkSchema = z.object({
  targetType: NoteLinkTargetTypeSchema,
  targetId: UuidSchema,
});
export type CreateNoteLinkInput = z.infer<typeof CreateNoteLinkSchema>;

export const NoteTagDtoSchema = z.object({
  id: UuidSchema,
  name: z.string(),
  slug: z.string(),
  colorHex: z.string().nullable(),
});
export type NoteTagDto = z.infer<typeof NoteTagDtoSchema>;

export const NoteLinkDtoSchema = z.object({
  id: UuidSchema,
  noteId: UuidSchema,
  targetType: NoteLinkTargetTypeSchema,
  targetId: UuidSchema,
  createdAt: z.string(),
});
export type NoteLinkDto = z.infer<typeof NoteLinkDtoSchema>;

export const NoteDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  title: z.string(),
  contentMarkdown: z.string(),
  folder: z.string().nullable(),
  isPinned: z.boolean(),
  isArchived: z.boolean(),
  deletedAt: z.string().nullable(),
  tags: z.array(NoteTagDtoSchema),
  links: z.array(NoteLinkDtoSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type NoteDto = z.infer<typeof NoteDtoSchema>;
