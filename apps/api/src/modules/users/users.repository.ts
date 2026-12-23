import type {
  CompleteOnboardingInput,
  UpdateUserProfileInput,
  UserProfileDto,
} from "@lifeos/shared";
import type { PrismaClient } from "@prisma/client";

export interface UserDataExport {
  exportedAt: string;
  profile: UserProfileDto;
  goals: unknown[];
  projects: unknown[];
  tasks: unknown[];
  habits: unknown[];
  calendarEvents: unknown[];
  notes: unknown[];
}

export interface UsersRepositoryPort {
  findProfileById(userId: string): Promise<UserProfileDto | null>;
  updateProfile(userId: string, input: UpdateUserProfileInput): Promise<UserProfileDto>;
  completeOnboarding(userId: string, input: CompleteOnboardingInput): Promise<UserProfileDto>;
  exportAllData(userId: string): Promise<UserDataExport | null>;
  deleteAccountCascade(userId: string): Promise<void>;
}

export class UsersRepository implements UsersRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async findProfileById(userId: string): Promise<UserProfileDto | null> {
    const user = await this.prisma.userProfile.findFirst({
      where: { id: userId, deletedAt: null },
    });
    return user ? this.mapUser(user) : null;
  }

  async updateProfile(userId: string, input: UpdateUserProfileInput): Promise<UserProfileDto> {
    const updated = await this.prisma.userProfile.update({
      where: { id: userId },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.weekStartsOn !== undefined ? { weekStartsOn: input.weekStartsOn } : {}),
        ...(input.workHoursStart !== undefined ? { workHoursStart: input.workHoursStart } : {}),
        ...(input.workHoursEnd !== undefined ? { workHoursEnd: input.workHoursEnd } : {}),
        ...(input.focusAreas !== undefined ? { focusAreas: input.focusAreas } : {}),
        ...(input.onboardingCompleted !== undefined
          ? { onboardingCompleted: input.onboardingCompleted }
          : {}),
      },
    });
    return this.mapUser(updated);
  }

  async completeOnboarding(
    userId: string,
    input: CompleteOnboardingInput,
  ): Promise<UserProfileDto> {
    const updated = await this.prisma.userProfile.update({
      where: { id: userId },
      data: {
        displayName: input.displayName,
        timezone: input.timezone,
        weekStartsOn: input.weekStartsOn,
        workHoursStart: input.workHoursStart,
        workHoursEnd: input.workHoursEnd,
        focusAreas: input.focusAreas,
        onboardingCompleted: true,
      },
    });
    return this.mapUser(updated);
  }

  async exportAllData(userId: string): Promise<UserDataExport | null> {
    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.userProfile.findFirst({
        where: { id: userId, deletedAt: null },
      });
      if (!profile) {
        return null;
      }

      const [goals, projects, tasks, habits, calendarEvents, notes] = await Promise.all([
        tx.goal.findMany({ where: { userId, deletedAt: null }, include: { checkIns: true } }),
        tx.project.findMany({
          where: { userId, deletedAt: null },
          include: { milestones: true },
        }),
        tx.task.findMany({ where: { userId, deletedAt: null } }),
        tx.habit.findMany({ where: { userId, deletedAt: null }, include: { logs: true } }),
        tx.calendarEvent.findMany({ where: { userId, deletedAt: null } }),
        tx.note.findMany({
          where: { userId, deletedAt: null },
          include: { tagAssignments: { include: { tag: true } }, links: true },
        }),
      ]);

      return {
        exportedAt: new Date().toISOString(),
        profile: this.mapUser(profile),
        goals,
        projects,
        tasks,
        habits,
        calendarEvents,
        notes,
      };
    });
  }

  async deleteAccountCascade(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.userProfile.delete({
        where: { id: userId },
      });
    });
  }

  private mapUser(row: {
    id: string;
    clerkUserId: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    timezone: string;
    weekStartsOn: number;
    workHoursStart: string;
    workHoursEnd: string;
    focusAreas: string[];
    role: "USER" | "PRO_USER" | "ADMIN";
    onboardingCompleted: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): UserProfileDto {
    return {
      id: row.id,
      clerkUserId: row.clerkUserId,
      email: row.email,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      timezone: row.timezone,
      weekStartsOn: row.weekStartsOn,
      workHoursStart: row.workHoursStart,
      workHoursEnd: row.workHoursEnd,
      focusAreas: row.focusAreas,
      role: row.role,
      onboardingCompleted: row.onboardingCompleted,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
