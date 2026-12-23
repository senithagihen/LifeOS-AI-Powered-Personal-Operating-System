import type {
  CreateProjectInput,
  CreateProjectMilestoneInput,
  ListProjectsQuery,
  ProjectDto,
  ProjectMemberRole,
  ProjectMilestoneDto,
  ProjectProgress,
  UpdateProjectInput,
  UpdateProjectMilestoneInput,
} from "@lifeos/shared";
import type { PrismaClient } from "@prisma/client";

export interface ProjectListResult {
  items: ProjectDto[];
  total: number;
}

export interface ProjectAccessRecord {
  id: string;
  userId: string;
  targetStartDate: string | null;
  targetEndDate: string | null;
  memberRole: ProjectMemberRole | null;
}

export interface ProjectRepositoryPort {
  verifyGoalOwnership(goalId: string, userId: string): Promise<boolean>;
  createWithOwner(userId: string, input: CreateProjectInput): Promise<ProjectDto>;
  list(userId: string, query: ListProjectsQuery): Promise<ProjectListResult>;
  findByIdForUser(projectId: string, userId: string): Promise<ProjectDto | null>;
  getAccessRecord(projectId: string, userId: string): Promise<ProjectAccessRecord | null>;
  update(projectId: string, input: UpdateProjectInput): Promise<ProjectDto>;
  archive(projectId: string): Promise<ProjectDto>;
  softDeleteWithTaskDisposition(
    projectId: string,
    userId: string,
    disposition: "MOVE_TO_INBOX" | "DELETE_TASKS",
  ): Promise<void>;
  createMilestone(
    projectId: string,
    userId: string,
    input: CreateProjectMilestoneInput,
  ): Promise<ProjectMilestoneDto>;
  findMilestoneById(projectId: string, milestoneId: string): Promise<ProjectMilestoneDto | null>;
  updateMilestone(
    milestoneId: string,
    input: UpdateProjectMilestoneInput,
  ): Promise<ProjectMilestoneDto>;
  deleteMilestone(milestoneId: string): Promise<void>;
}

function toIsoDateOnly(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

function parseDateOnly(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function computeProjectProgress(
  tasks: Array<{ status: string }>,
  milestones: Array<{ isCompleted: boolean }>,
): ProjectProgress {
  const activeTasks = tasks.filter((t) => t.status !== "CANCELLED");
  const totalTasks = activeTasks.length;
  const completedTasks = activeTasks.filter((t) => t.status === "DONE").length;
  const totalMilestones = milestones.length;
  const completedMilestones = milestones.filter((m) => m.isCompleted).length;

  let percentage = 0;
  if (totalTasks > 0) {
    percentage = Math.round((completedTasks / totalTasks) * 100);
  } else if (totalMilestones > 0) {
    percentage = Math.round((completedMilestones / totalMilestones) * 100);
  }

  return {
    totalTasks,
    completedTasks,
    totalMilestones,
    completedMilestones,
    percentage,
  };
}

export class ProjectRepository implements ProjectRepositoryPort {
  constructor(private readonly prisma: PrismaClient) {}

  async verifyGoalOwnership(goalId: string, userId: string): Promise<boolean> {
    const goal = await this.prisma.goal.findFirst({
      where: { id: goalId, userId, deletedAt: null },
      select: { id: true },
    });
    return Boolean(goal);
  }

  async createWithOwner(userId: string, input: CreateProjectInput): Promise<ProjectDto> {
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          userId,
          goalId: input.goalId ?? null,
          title: input.title,
          description: input.description ?? null,
          status: input.status,
          targetStartDate: input.targetStartDate ? parseDateOnly(input.targetStartDate) : null,
          targetEndDate: input.targetEndDate ? parseDateOnly(input.targetEndDate) : null,
          colorHex: input.colorHex ?? null,
          icon: input.icon ?? null,
        },
        include: {
          milestones: { orderBy: { sortOrder: "asc" } },
          tasks: { where: { deletedAt: null }, select: { status: true } },
        },
      });

      await tx.projectMember.create({
        data: {
          projectId: project.id,
          userId,
          role: "OWNER",
        },
      });

      return this.mapProject(project);
    });
  }

  async list(userId: string, query: ListProjectsQuery): Promise<ProjectListResult> {
    const where = {
      deletedAt: null,
      OR: [{ userId }, { members: { some: { userId } } }],
      ...(query.status
        ? { status: query.status }
        : query.includeArchived
          ? {}
          : { status: { not: "ARCHIVED" as const } }),
      ...(query.goalId ? { goalId: query.goalId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" as const } },
              { description: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
        include: {
          milestones: { orderBy: { sortOrder: "asc" } },
          tasks: { where: { deletedAt: null }, select: { status: true } },
        },
      }),
      this.prisma.project.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.mapProject(row)),
      total,
    };
  }

  async findByIdForUser(projectId: string, userId: string): Promise<ProjectDto | null> {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        deletedAt: null,
        OR: [{ userId }, { members: { some: { userId } } }],
      },
      include: {
        milestones: { orderBy: { sortOrder: "asc" } },
        tasks: { where: { deletedAt: null }, select: { status: true } },
      },
    });

    return project ? this.mapProject(project) : null;
  }

  async getAccessRecord(projectId: string, userId: string): Promise<ProjectAccessRecord | null> {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        deletedAt: null,
        OR: [{ userId }, { members: { some: { userId } } }],
      },
      select: {
        id: true,
        userId: true,
        targetStartDate: true,
        targetEndDate: true,
        members: {
          where: { userId },
          select: { role: true },
          take: 1,
        },
      },
    });

    if (!project) {
      return null;
    }

    const memberRole = project.userId === userId ? "OWNER" : (project.members[0]?.role ?? null);

    return {
      id: project.id,
      userId: project.userId,
      targetStartDate: toIsoDateOnly(project.targetStartDate),
      targetEndDate: toIsoDateOnly(project.targetEndDate),
      memberRole,
    };
  }

  async update(projectId: string, input: UpdateProjectInput): Promise<ProjectDto> {
    const project = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.goalId !== undefined ? { goalId: input.goalId } : {}),
        ...(input.status !== undefined
          ? {
              status: input.status,
              archivedAt: input.status === "ARCHIVED" ? new Date() : null,
            }
          : {}),
        ...(input.targetStartDate !== undefined
          ? {
              targetStartDate: input.targetStartDate ? parseDateOnly(input.targetStartDate) : null,
            }
          : {}),
        ...(input.targetEndDate !== undefined
          ? {
              targetEndDate: input.targetEndDate ? parseDateOnly(input.targetEndDate) : null,
            }
          : {}),
        ...(input.colorHex !== undefined ? { colorHex: input.colorHex } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
      },
      include: {
        milestones: { orderBy: { sortOrder: "asc" } },
        tasks: { where: { deletedAt: null }, select: { status: true } },
      },
    });

    return this.mapProject(project);
  }

  async archive(projectId: string): Promise<ProjectDto> {
    const project = await this.prisma.project.update({
      where: { id: projectId },
      data: { status: "ARCHIVED", archivedAt: new Date() },
      include: {
        milestones: { orderBy: { sortOrder: "asc" } },
        tasks: { where: { deletedAt: null }, select: { status: true } },
      },
    });

    return this.mapProject(project);
  }

  async softDeleteWithTaskDisposition(
    projectId: string,
    userId: string,
    disposition: "MOVE_TO_INBOX" | "DELETE_TASKS",
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.project.update({
        where: { id: projectId },
        data: { deletedAt: now },
      });

      if (disposition === "DELETE_TASKS") {
        await tx.task.updateMany({
          where: { projectId, userId, deletedAt: null },
          data: { deletedAt: now },
        });
      } else {
        await tx.task.updateMany({
          where: { projectId, deletedAt: null },
          data: { projectId: null },
        });
      }
    });
  }

  async createMilestone(
    projectId: string,
    userId: string,
    input: CreateProjectMilestoneInput,
  ): Promise<ProjectMilestoneDto> {
    const milestone = await this.prisma.projectMilestone.create({
      data: {
        projectId,
        userId,
        title: input.title,
        dueDate: input.dueDate ? parseDateOnly(input.dueDate) : null,
        sortOrder: input.sortOrder,
      },
    });

    return this.mapMilestone(milestone);
  }

  async findMilestoneById(
    projectId: string,
    milestoneId: string,
  ): Promise<ProjectMilestoneDto | null> {
    const milestone = await this.prisma.projectMilestone.findFirst({
      where: { id: milestoneId, projectId },
    });
    return milestone ? this.mapMilestone(milestone) : null;
  }

  async updateMilestone(
    milestoneId: string,
    input: UpdateProjectMilestoneInput,
  ): Promise<ProjectMilestoneDto> {
    const milestone = await this.prisma.projectMilestone.update({
      where: { id: milestoneId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.dueDate !== undefined
          ? { dueDate: input.dueDate ? parseDateOnly(input.dueDate) : null }
          : {}),
        ...(input.isCompleted !== undefined
          ? {
              isCompleted: input.isCompleted,
              completedAt: input.isCompleted ? new Date() : null,
            }
          : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });

    return this.mapMilestone(milestone);
  }

  async deleteMilestone(milestoneId: string): Promise<void> {
    await this.prisma.projectMilestone.delete({
      where: { id: milestoneId },
    });
  }

  private mapMilestone(row: {
    id: string;
    projectId: string;
    title: string;
    dueDate: Date | null;
    isCompleted: boolean;
    completedAt: Date | null;
    sortOrder: number;
    createdAt: Date;
    updatedAt: Date;
  }): ProjectMilestoneDto {
    return {
      id: row.id,
      projectId: row.projectId,
      title: row.title,
      dueDate: toIsoDateOnly(row.dueDate),
      isCompleted: row.isCompleted,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapProject(row: {
    id: string;
    userId: string;
    goalId: string | null;
    title: string;
    description: string | null;
    status: "PLANNING" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "ARCHIVED";
    targetStartDate: Date | null;
    targetEndDate: Date | null;
    colorHex: string | null;
    icon: string | null;
    archivedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    milestones: Array<{
      id: string;
      projectId: string;
      title: string;
      dueDate: Date | null;
      isCompleted: boolean;
      completedAt: Date | null;
      sortOrder: number;
      createdAt: Date;
      updatedAt: Date;
    }>;
    tasks: Array<{ status: string }>;
  }): ProjectDto {
    return {
      id: row.id,
      userId: row.userId,
      goalId: row.goalId,
      title: row.title,
      description: row.description,
      status: row.status,
      targetStartDate: toIsoDateOnly(row.targetStartDate),
      targetEndDate: toIsoDateOnly(row.targetEndDate),
      colorHex: row.colorHex,
      icon: row.icon,
      archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
      progress: computeProjectProgress(row.tasks, row.milestones),
      milestones: row.milestones.map((m) => this.mapMilestone(m)),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
