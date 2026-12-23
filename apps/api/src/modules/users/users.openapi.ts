import {
  CompleteOnboardingSchema,
  DeleteAccountSchema,
  UpdateUserProfileSchema,
  UserProfileDtoSchema,
} from "@lifeos/shared";
import type { OpenApiRegistry } from "../../config/openapi.js";

export function registerUsersOpenApi(registry: OpenApiRegistry): void {
  registry.registerSchema("UserProfile", UserProfileDtoSchema);

  registry.registerEndpoint({
    method: "get",
    path: "/users/me",
    tags: ["Users"],
    summary: "Get authenticated user's profile and rhythm preferences",
    responses: { 200: { description: "User profile", schema: UserProfileDtoSchema } },
  });

  registry.registerEndpoint({
    method: "patch",
    path: "/users/me",
    tags: ["Users"],
    summary: "Update authenticated user's profile preferences",
    bodySchema: UpdateUserProfileSchema,
    responses: { 200: { description: "Updated user profile", schema: UserProfileDtoSchema } },
  });

  registry.registerEndpoint({
    method: "post",
    path: "/users/me/onboarding",
    tags: ["Users"],
    summary: "Complete onboarding preferences",
    bodySchema: CompleteOnboardingSchema,
    responses: { 200: { description: "Onboarding completed", schema: UserProfileDtoSchema } },
  });

  registry.registerEndpoint({
    method: "get",
    path: "/users/me/export",
    tags: ["Users"],
    summary: "Export all personal user records as JSON",
    responses: { 200: { description: "Full user data export" } },
  });

  registry.registerEndpoint({
    method: "delete",
    path: "/users/me",
    tags: ["Users"],
    summary: "Permanently delete user account and cascade personal data",
    bodySchema: DeleteAccountSchema,
    responses: { 204: { description: "Account deleted" } },
  });
}
