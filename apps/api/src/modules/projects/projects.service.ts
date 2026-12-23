import type {
  CreateProjectInput,
  CreateProjectMilestoneInput,
  ListProjectsQuery,
  ProjectDto,
  ProjectMilestoneDto,
  UpdateProjectInput,
  UpdateProjectMilestoneInput,
} from "@lifeos/shared";
import type { AuthenticatedUserContext } from "../../types/auth.types.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../../utils/errors.js";
import type {
  ProjectAccessRecord,
  ProjectListResult,
  ProjectRepositoryPort,
} from "./projects.repository.js";

export class ProjectsService {
  constructor(private readonly projectRepo: ProjectRepositoryPort) {}

  async createProject(
    actor: AuthenticatedUserContext,
    input: CreateProjectInput,
  ): Promise<ProjectDto> {
    if (input.goalId) {
      const ownsGoal = await this.projectRepo.verifyGoalOwnership(input.goalId, actor.userId);
      if (!ownsGoal) {
        throw new NotFoundError("Goal not found");
      }
    }

    return this.projectRepo.createWithOwner(actor.userId, input);
  }

  async listProjects(
    actor: AuthenticatedUserContext,
    query: ListProjectsQuery,
  ): Promise<ProjectListResult> {
    return this.projectRepo.list(actor.userId, query);
  }

  async getProjectById(actor: AuthenticatedUserContext, projectId: string): Promise<ProjectDto> {
    const project = await this.projectRepo.findByIdForUser(projectId, actor.userId);
    if (!project) {
      throw new NotFoundError("Project not found");
    }
    return project;
  }

  async updateProject(
    actor: AuthenticatedUserContext,
    projectId: string,
    input: UpdateProjectInput,
  ): Promise<ProjectDto> {
    const access = await this.requireWriteAccess(projectId, actor.userId);

    const nextStart =
      input.targetStartDate !== undefined ? input.targetStartDate : access.targetStartDate;
    const nextEnd = input.targetEndDate !== undefined ? input.targetEndDate : access.targetEndDate;

    if (nextStart && nextEnd && nextEnd < nextStart) {
      throw new ValidationError("Invalid project date range", [
        {
          path: "targetEndDate",
          message: "targetEndDate must be on or after targetStartDate",
        },
      ]);
    }

    if (input.goalId) {
      const ownsGoal = await this.projectRepo.verifyGoalOwnership(input.goalId, actor.userId);
      if (!ownsGoal) {
        throw new NotFoundError("Goal not found");
      }
    }

    return this.projectRepo.update(projectId, input);
  }

  async archiveProject(actor: AuthenticatedUserContext, projectId: string): Promise<ProjectDto> {
    await this.requireWriteAccess(projectId, actor.userId);
    return this.projectRepo.archive(projectId);
  }

  async deleteProject(
    actor: AuthenticatedUserContext,
    projectId: string,
    disposition: "MOVE_TO_INBOX" | "DELETE_TASKS",
  ): Promise<void> {
    const access = await this.requireAccess(projectId, actor.userId);
    if (access.userId !== actor.userId && access.memberRole !== "OWNER") {
      throw new ForbiddenError("Only the project owner can delete this project");
    }
    await this.projectRepo.softDeleteWithTaskDisposition(projectId, actor.userId, disposition);
  }

  async createMilestone(
    actor: AuthenticatedUserContext,
    projectId: string,
    input: CreateProjectMilestoneInput,
  ): Promise<ProjectMilestoneDto> {
    await this.requireWriteAccess(projectId, actor.userId);
    return this.projectRepo.createMilestone(projectId, actor.userId, input);
  }

  async updateMilestone(
    actor: AuthenticatedUserContext,
    projectId: string,
    milestoneId: string,
    input: UpdateProjectMilestoneInput,
  ): Promise<ProjectMilestoneDto> {
    await this.requireWriteAccess(projectId, actor.userId);
    const existing = await this.projectRepo.findMilestoneById(projectId, milestoneId);
    if (!existing) {
      throw new NotFoundError("Milestone not found");
    }
    return this.projectRepo.updateMilestone(milestoneId, input);
  }

  async deleteMilestone(
    actor: AuthenticatedUserContext,
    projectId: string,
    milestoneId: string,
  ): Promise<void> {
    await this.requireWriteAccess(projectId, actor.userId);
    const existing = await this.projectRepo.findMilestoneById(projectId, milestoneId);
    if (!existing) {
      throw new NotFoundError("Milestone not found");
    }
    await this.projectRepo.deleteMilestone(milestoneId);
  }

  private async requireAccess(projectId: string, userId: string): Promise<ProjectAccessRecord> {
    const access = await this.projectRepo.getAccessRecord(projectId, userId);
    if (!access) {
      throw new NotFoundError("Project not found");
    }
    return access;
  }

  private async requireWriteAccess(
    projectId: string,
    userId: string,
  ): Promise<ProjectAccessRecord> {
    const access = await this.requireAccess(projectId, userId);
    if (
      access.userId !== userId &&
      access.memberRole !== "OWNER" &&
      access.memberRole !== "EDITOR"
    ) {
      throw new ForbiddenError("Write access is required for this project");
    }
    return access;
  }
}
