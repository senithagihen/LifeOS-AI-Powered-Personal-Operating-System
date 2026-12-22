import type { UserProfileRepositoryPort } from "../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext, ClerkAuthIdentity } from "../types/auth.types.js";
import { UnauthorizedError } from "../utils/errors.js";

export class AuthContextService {
  constructor(private readonly userProfileRepo: UserProfileRepositoryPort) {}

  async resolveAuthenticatedUser(identity: ClerkAuthIdentity): Promise<AuthenticatedUserContext> {
    if (!identity.clerkUserId) {
      throw new UnauthorizedError("Verified Clerk user ID is required");
    }

    const existing = await this.userProfileRepo.findByClerkUserId(identity.clerkUserId);
    if (existing) {
      return existing;
    }

    return this.userProfileRepo.upsertFromClerkIdentity(identity);
  }
}
