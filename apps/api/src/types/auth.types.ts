import type { UserRole } from "@lifeos/shared";

export interface ClerkAuthIdentity {
  clerkUserId: string;
  sessionId: string | null;
  email?: string;
  displayName?: string;
  avatarUrl?: string;
}

export interface AuthenticatedUserContext {
  userId: string;
  clerkUserId: string;
  email: string;
  displayName: string;
  role: UserRole;
  timezone: string;
  onboardingCompleted: boolean;
}
