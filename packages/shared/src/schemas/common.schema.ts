import { z } from "zod";

export const APP_NAME = "LifeOS" as const;
export const API_V1_PREFIX = "/api/v1" as const;

export const UuidSchema = z.string().uuid();
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Must be YYYY-MM-DD");
export const IsoDateTimeSchema = z.string().datetime({ offset: true });
export const TimeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Must be HH:MM");
export const HexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Must be a 6-digit hex color");
export const SortOrderSchema = z.enum(["asc", "desc"]);

export const BooleanQueryParamSchema = z.preprocess((val) => {
  if (val === "true" || val === true) return true;
  if (val === "false" || val === false) return false;
  return val;
}, z.boolean());

export const USER_ROLES = ["USER", "PRO_USER", "ADMIN"] as const;
export const UserRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const HealthStatusSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  timestamp: z.string().datetime(),
  checks: z
    .object({
      database: z.enum(["up", "down", "skipped"]),
    })
    .optional(),
});

export type HealthStatus = z.infer<typeof HealthStatusSchema>;

export const ApiErrorDetailSchema = z.object({
  path: z.string(),
  message: z.string(),
  code: z.string().optional(),
});

export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string().optional(),
    details: z.array(ApiErrorDetailSchema).optional(),
  }),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(100),
  total: z.number().int().min(0).optional(),
});

export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const ApiMetaSchema = z.object({
  requestId: z.string(),
  timestamp: z.string().datetime(),
  pagination: PaginationMetaSchema.optional(),
});

export type ApiMeta = z.infer<typeof ApiMetaSchema>;

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;
