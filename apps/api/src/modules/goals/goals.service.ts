import type {
  CreateGoalCheckInInput,
  CreateGoalInput,
  GoalCheckInDto,
  GoalDto,
  ListGoalsQuery,
  UpdateGoalInput,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { NotFoundError, ValidationError } from "../../utils/errors.js";
import { formatLocalDate } from "../../utils/timezone.js";
import type { GoalListResult, GoalRepositoryPort } from "./goals.repository.js";

export class GoalsService {
  constructor(private readonly goalRepo: GoalRepositoryPort) {}

  async createGoal(actor: AuthenticatedUserContext, input: CreateGoalInput): Promise<GoalDto> {
    return this.goalRepo.create(actor.userId, input);
  }

  async listGoals(actor: AuthenticatedUserContext, query: ListGoalsQuery): Promise<GoalListResult> {
    return this.goalRepo.list(actor.userId, query);
  }

  async getGoalById(actor: AuthenticatedUserContext, goalId: string): Promise<GoalDto> {
    const goal = await this.goalRepo.findByIdForUser(goalId, actor.userId);
    if (!goal) {
      throw new NotFoundError("Goal not found");
    }
    return goal;
  }

  async updateGoal(
    actor: AuthenticatedUserContext,
    goalId: string,
    input: UpdateGoalInput,
  ): Promise<GoalDto> {
    const existing = await this.goalRepo.findExistingForUser(goalId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Goal not found");
    }

    const nextMetricType = input.metricType ?? existing.metricType;
    const nextStart = input.startValue !== undefined ? input.startValue : existing.startValue;
    const nextTarget = input.targetValue !== undefined ? input.targetValue : existing.targetValue;

    if (nextMetricType === "NUMERIC") {
      const effectiveStart = nextStart ?? 0;
      if (nextTarget === null || nextTarget === effectiveStart) {
        throw new ValidationError("NUMERIC goals require targetValue differing from startValue", [
          { path: "targetValue", message: "targetValue must differ from startValue" },
        ]);
      }
    }

    return this.goalRepo.update(goalId, input);
  }

  async deleteGoal(actor: AuthenticatedUserContext, goalId: string): Promise<void> {
    const existing = await this.goalRepo.findExistingForUser(goalId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Goal not found");
    }
    await this.goalRepo.softDelete(goalId);
  }

  async logCheckIn(
    actor: AuthenticatedUserContext,
    goalId: string,
    input: CreateGoalCheckInInput,
  ): Promise<GoalCheckInDto> {
    const existing = await this.goalRepo.findExistingForUser(goalId, actor.userId);
    if (!existing) {
      throw new NotFoundError("Goal not found");
    }

    const localDate = input.localDate ?? formatLocalDate(new Date(), actor.timezone);
    return this.goalRepo.createCheckInTransaction(goalId, actor.userId, localDate, input);
  }
}
