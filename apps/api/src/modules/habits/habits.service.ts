import type {
  CreateHabitInput,
  HabitDto,
  HabitLogDto,
  ListHabitLogsQuery,
  ListHabitsQuery,
  UpdateHabitInput,
  UpsertHabitLogInput,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError, ValidationError } from "../../utils/errors.js";
import { formatLocalDate } from "../../utils/timezone.js";
import type { HabitListResult, HabitRepositoryPort } from "./habits.repository.js";
import { assertValidHabitLogDate } from "./habits.streak.js";

export class HabitsService {
  constructor(private readonly habitRepo: HabitRepositoryPort) {}

  async createHabit(actor: AuthenticatedUserContext, input: CreateHabitInput): Promise<HabitDto> {
    if (input.goalId) {
      const ownsGoal = await this.habitRepo.verifyGoalOwnership(input.goalId, actor.userId);
      if (!ownsGoal) {
        throw new NotFoundError("Goal not found");
      }
    }

    const userLocalToday = formatLocalDate(new Date(), actor.timezone);
    return this.habitRepo.create(actor.userId, userLocalToday, input);
  }

  async listHabits(
    actor: AuthenticatedUserContext,
    query: ListHabitsQuery,
  ): Promise<HabitListResult> {
    const userLocalToday = formatLocalDate(new Date(), actor.timezone);
    return this.habitRepo.list(actor.userId, userLocalToday, query);
  }

  async getHabitById(actor: AuthenticatedUserContext, habitId: string): Promise<HabitDto> {
    const userLocalToday = formatLocalDate(new Date(), actor.timezone);
    const habit = await this.habitRepo.findByIdForUser(habitId, actor.userId, userLocalToday);
    if (!habit) {
      throw new NotFoundError("Habit not found");
    }
    return habit;
  }

  async updateHabit(
    actor: AuthenticatedUserContext,
    habitId: string,
    input: UpdateHabitInput,
  ): Promise<HabitDto> {
    const existing = await this.habitRepo.findExistingForUser(habitId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Habit not found");
    }

    const nextFrequency = input.frequencyType ?? existing.frequencyType;
    const nextDays = input.targetDaysOfWeek ?? existing.targetDaysOfWeek;
    if (nextFrequency === "SPECIFIC_DAYS" && nextDays.length === 0) {
      throw new ValidationError("targetDaysOfWeek is required for SPECIFIC_DAYS habits", [
        { path: "targetDaysOfWeek", message: "Provide at least one weekday (0-6)" },
      ]);
    }

    if (input.goalId) {
      const ownsGoal = await this.habitRepo.verifyGoalOwnership(input.goalId, actor.userId);
      if (!ownsGoal) {
        throw new NotFoundError("Goal not found");
      }
    }

    const userLocalToday = formatLocalDate(new Date(), actor.timezone);
    return this.habitRepo.update(habitId, userLocalToday, input);
  }

  async deleteHabit(actor: AuthenticatedUserContext, habitId: string): Promise<void> {
    const existing = await this.habitRepo.findExistingForUser(habitId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Habit not found");
    }
    await this.habitRepo.softDelete(habitId);
  }

  async logHabitCheckIn(
    actor: AuthenticatedUserContext,
    habitId: string,
    localDate: string,
    input: UpsertHabitLogInput,
  ): Promise<HabitLogDto> {
    const existing = await this.habitRepo.findExistingForUser(habitId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Habit not found");
    }

    const userLocalToday = formatLocalDate(new Date(), actor.timezone);
    assertValidHabitLogDate(localDate, userLocalToday);

    const isCompleted =
      input.isCompleted !== undefined
        ? input.isCompleted
        : existing.frequencyType === "WEEKLY_COUNT"
          ? input.completedCount >= 1
          : input.completedCount >= existing.targetCountPerPeriod;

    return this.habitRepo.upsertLog(habitId, actor.userId, localDate, input, isCompleted);
  }

  async listHabitLogs(
    actor: AuthenticatedUserContext,
    habitId: string,
    query: ListHabitLogsQuery,
  ): Promise<HabitLogDto[]> {
    const existing = await this.habitRepo.findExistingForUser(habitId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Habit not found");
    }
    return this.habitRepo.listLogs(habitId, actor.userId, query);
  }
}
