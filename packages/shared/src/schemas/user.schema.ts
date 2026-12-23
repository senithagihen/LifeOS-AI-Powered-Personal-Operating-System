import { z } from "zod";
import { TimeOfDaySchema, UserRoleSchema, UuidSchema } from "./common.schema.js";

export function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const IanaTimezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidIanaTimezone, "Must be a valid IANA timezone");

export const UpdateUserProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  timezone: IanaTimezoneSchema.optional(),
  weekStartsOn: z.number().int().min(0).max(1).optional(),
  workHoursStart: TimeOfDaySchema.optional(),
  workHoursEnd: TimeOfDaySchema.optional(),
  focusAreas: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  onboardingCompleted: z.boolean().optional(),
});
export type UpdateUserProfileInput = z.infer<typeof UpdateUserProfileSchema>;

export const CompleteOnboardingSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  timezone: IanaTimezoneSchema,
  weekStartsOn: z.number().int().min(0).max(1).default(1),
  workHoursStart: TimeOfDaySchema.default("09:00"),
  workHoursEnd: TimeOfDaySchema.default("17:30"),
  focusAreas: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});
export type CompleteOnboardingInput = z.infer<typeof CompleteOnboardingSchema>;

export const DeleteAccountSchema = z.object({
  confirmText: z.literal("DELETE"),
});
export type DeleteAccountInput = z.infer<typeof DeleteAccountSchema>;

export const UserProfileDtoSchema = z.object({
  id: UuidSchema,
  clerkUserId: z.string(),
  email: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
  timezone: z.string(),
  weekStartsOn: z.number().int(),
  workHoursStart: z.string(),
  workHoursEnd: z.string(),
  focusAreas: z.array(z.string()),
  role: UserRoleSchema,
  onboardingCompleted: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type UserProfileDto = z.infer<typeof UserProfileDtoSchema>;
