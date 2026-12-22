import type { PrismaClient } from "@prisma/client";
import type { AuthenticatedUserContext, ClerkAuthIdentity } from "../types/auth.types.js";

export interface UserProfileRepositoryPort {
  findByClerkUserId(clerkUserId: string): Promise<AuthenticatedUserContext | null>;
  upsertFromClerkIdentity(identity: ClerkAuthIdentity): Promise<AuthenticatedUserContext>;
}

export class UserProfileRepository implements UserProfileRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findByClerkUserId(clerkUserId: string): Promise<AuthenticatedUserContext | null> {
    const profile = await this.prisma.userProfile.findFirst({
      where: {
        clerkUserId,
        deletedAt: null,
      },
      select: {
        id: true,
        clerkUserId: true,
        email: true,
        displayName: true,
        role: true,
        timezone: true,
        onboardingCompleted: true,
      },
    });

    if (!profile) {
      return null;
    }

    return {
      userId: profile.id,
      clerkUserId: profile.clerkUserId,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role,
      timezone: profile.timezone,
      onboardingCompleted: profile.onboardingCompleted,
    };
  }

  async upsertFromClerkIdentity(identity: ClerkAuthIdentity): Promise<AuthenticatedUserContext> {
    const fallbackEmail = `${identity.clerkUserId}@users.lifeos.local`;
    const email = identity.email ?? fallbackEmail;
    const displayName = identity.displayName ?? "LifeOS User";

    const profile = await this.prisma.userProfile.upsert({
      where: {
        clerkUserId: identity.clerkUserId,
      },
      update: {
        ...(identity.email ? { email: identity.email } : {}),
        ...(identity.displayName ? { displayName: identity.displayName } : {}),
        ...(identity.avatarUrl ? { avatarUrl: identity.avatarUrl } : {}),
      },
      create: {
        clerkUserId: identity.clerkUserId,
        email,
        displayName,
        ...(identity.avatarUrl ? { avatarUrl: identity.avatarUrl } : {}),
      },
      select: {
        id: true,
        clerkUserId: true,
        email: true,
        displayName: true,
        role: true,
        timezone: true,
        onboardingCompleted: true,
      },
    });

    return {
      userId: profile.id,
      clerkUserId: profile.clerkUserId,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role,
      timezone: profile.timezone,
      onboardingCompleted: profile.onboardingCompleted,
    };
  }
}
