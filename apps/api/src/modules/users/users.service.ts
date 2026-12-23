import type {
  CompleteOnboardingInput,
  UpdateUserProfileInput,
  UserProfileDto,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError, ValidationError } from "../../utils/errors.js";
import type { UserDataExport, UsersRepositoryPort } from "./users.repository.js";

export class UsersService {
  constructor(private readonly usersRepo: UsersRepositoryPort) {}

  async getMyProfile(actor: AuthenticatedUserContext): Promise<UserProfileDto> {
    const profile = await this.usersRepo.findProfileById(actor.userId);
    if (!profile) {
      throw new NotFoundError("User profile not found");
    }
    return profile;
  }

  async updateMyProfile(
    actor: AuthenticatedUserContext,
    input: UpdateUserProfileInput,
  ): Promise<UserProfileDto> {
    const existing = await this.getMyProfile(actor);
    const nextStart = input.workHoursStart ?? existing.workHoursStart;
    const nextEnd = input.workHoursEnd ?? existing.workHoursEnd;

    if (nextEnd <= nextStart) {
      throw new ValidationError("workHoursEnd must be after workHoursStart", [
        { path: "workHoursEnd", message: "workHoursEnd must be after workHoursStart" },
      ]);
    }

    return this.usersRepo.updateProfile(actor.userId, input);
  }

  async completeOnboarding(
    actor: AuthenticatedUserContext,
    input: CompleteOnboardingInput,
  ): Promise<UserProfileDto> {
    if (input.workHoursEnd <= input.workHoursStart) {
      throw new ValidationError("workHoursEnd must be after workHoursStart", [
        { path: "workHoursEnd", message: "workHoursEnd must be after workHoursStart" },
      ]);
    }

    return this.usersRepo.completeOnboarding(actor.userId, input);
  }

  async exportMyData(actor: AuthenticatedUserContext): Promise<UserDataExport> {
    const exported = await this.usersRepo.exportAllData(actor.userId);
    if (!exported) {
      throw new NotFoundError("User profile not found");
    }
    return exported;
  }

  async deleteMyAccount(actor: AuthenticatedUserContext): Promise<void> {
    await this.getMyProfile(actor);
    await this.usersRepo.deleteAccountCascade(actor.userId);
  }
}
