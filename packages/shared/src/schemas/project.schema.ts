import { z } from "zod";
import {
  BooleanQueryParamSchema,
  HexColorSchema,
  IsoDateSchema,
  PaginationQuerySchema,
  SortOrderSchema,
  UuidSchema,
} from "./common.schema.js";

export const PROJECT_STATUSES = ["PLANNING", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"] as const;
export const ProjectStatusSchema = z.enum(PROJECT_STATUSES);
export type ProjectStatus = z.infer<typeof ProjectStatusSchema>;

export const PROJECT_MEMBER_ROLES = ["OWNER", "EDITOR", "VIEWER"] as const;
export const ProjectMemberRoleSchema = z.enum(PROJECT_MEMBER_ROLES);
export type ProjectMemberRole = z.infer<typeof ProjectMemberRoleSchema>;

export const ProjectIdParamsSchema = z.object({
  projectId: UuidSchema,
});
export type ProjectIdParams = z.infer<typeof ProjectIdParamsSchema>;

export const ProjectMilestoneParamsSchema = z.object({
  projectId: UuidSchema,
  milestoneId: UuidSchema,
});
export type ProjectMilestoneParams = z.infer<typeof ProjectMilestoneParamsSchema>;

export const CreateProjectSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().max(10_000).optional(),
    goalId: UuidSchema.optional(),
    status: ProjectStatusSchema.default("PLANNING"),
    targetStartDate: IsoDateSchema.optional(),
    targetEndDate: IsoDateSchema.optional(),
    colorHex: HexColorSchema.optional(),
    icon: z.string().trim().min(1).max(40).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.targetStartDate && data.targetEndDate && data.targetEndDate < data.targetStartDate) {
      ctx.addIssue({
        code: "custom",
        path: ["targetEndDate"],
        message: "targetEndDate must be on or after targetStartDate",
      });
    }
  });
export type CreateProjectInput = z.infer<typeof CreateProjectSchema>;

export const UpdateProjectSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().max(10_000).nullable().optional(),
    goalId: UuidSchema.nullable().optional(),
    status: ProjectStatusSchema.optional(),
    targetStartDate: IsoDateSchema.nullable().optional(),
    targetEndDate: IsoDateSchema.nullable().optional(),
    colorHex: HexColorSchema.nullable().optional(),
    icon: z.string().trim().min(1).max(40).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.targetStartDate && data.targetEndDate && data.targetEndDate < data.targetStartDate) {
      ctx.addIssue({
        code: "custom",
        path: ["targetEndDate"],
        message: "targetEndDate must be on or after targetStartDate",
      });
    }
  });
export type UpdateProjectInput = z.infer<typeof UpdateProjectSchema>;

export const DeleteProjectQuerySchema = z.object({
  taskDisposition: z.enum(["MOVE_TO_INBOX", "DELETE_TASKS"]).default("MOVE_TO_INBOX"),
});
export type DeleteProjectQuery = z.infer<typeof DeleteProjectQuerySchema>;

export const ListProjectsQuerySchema = PaginationQuerySchema.extend({
  status: ProjectStatusSchema.optional(),
  goalId: UuidSchema.optional(),
  includeArchived: BooleanQueryParamSchema.default(false),
  search: z.string().trim().max(120).optional(),
  sortBy: z.enum(["updatedAt", "createdAt", "targetEndDate", "title"]).default("updatedAt"),
  sortOrder: SortOrderSchema.default("desc"),
});
export type ListProjectsQuery = z.infer<typeof ListProjectsQuerySchema>;

export const CreateProjectMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(160),
  dueDate: IsoDateSchema.optional(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
});
export type CreateProjectMilestoneInput = z.infer<typeof CreateProjectMilestoneSchema>;

export const UpdateProjectMilestoneSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  dueDate: IsoDateSchema.nullable().optional(),
  isCompleted: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});
export type UpdateProjectMilestoneInput = z.infer<typeof UpdateProjectMilestoneSchema>;

export const ProjectMilestoneDtoSchema = z.object({
  id: UuidSchema,
  projectId: UuidSchema,
  title: z.string(),
  dueDate: z.string().nullable(),
  isCompleted: z.boolean(),
  completedAt: z.string().nullable(),
  sortOrder: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectMilestoneDto = z.infer<typeof ProjectMilestoneDtoSchema>;

export const ProjectProgressSchema = z.object({
  totalTasks: z.number().int().min(0),
  completedTasks: z.number().int().min(0),
  totalMilestones: z.number().int().min(0),
  completedMilestones: z.number().int().min(0),
  percentage: z.number().int().min(0).max(100),
});
export type ProjectProgress = z.infer<typeof ProjectProgressSchema>;

export const ProjectDtoSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  goalId: UuidSchema.nullable(),
  title: z.string(),
  description: z.string().nullable(),
  status: ProjectStatusSchema,
  targetStartDate: z.string().nullable(),
  targetEndDate: z.string().nullable(),
  colorHex: z.string().nullable(),
  icon: z.string().nullable(),
  archivedAt: z.string().nullable(),
  progress: ProjectProgressSchema,
  milestones: z.array(ProjectMilestoneDtoSchema).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectDto = z.infer<typeof ProjectDtoSchema>;
