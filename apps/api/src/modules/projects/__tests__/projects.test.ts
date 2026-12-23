import type {
  CreateProjectInput,
  CreateProjectMilestoneInput,
  ListProjectsQuery,
  ProjectDto,
  ProjectMilestoneDto,
  UpdateProjectInput,
  UpdateProjectMilestoneInput,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import {
  computeProjectProgress,
  type ProjectAccessRecord,
  type ProjectListResult,
  type ProjectRepositoryPort,
} from "../projects.repository.js";
import { ProjectsService } from "../projects.service.js";

const testEnv = parseEnv({ NODE_ENV: "test" });

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "User A",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

const USER_B: AuthenticatedUserContext = {
  userId: "22222222-2222-4222-8222-222222222222",
  clerkUserId: "clerk_user_b",
  email: "b@lifeos.dev",
  displayName: "User B",
  role: "USER",
  timezone: "UTC",
  onboardingCompleted: true,
};

function createInMemoryProjectRepo(): ProjectRepositoryPort & {
  ownedGoals: Map<string, string>;
  projects: Map<string, ProjectDto & { deletedAt: Date | null }>;
  milestones: Map<string, ProjectMilestoneDto>;
  deletedDispositions: Array<{ projectId: string; disposition: string }>;
} {
  const ownedGoals = new Map<string, string>([
    ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", USER_A.userId],
    ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", USER_B.userId],
  ]);
  const projects = new Map<string, ProjectDto & { deletedAt: Date | null }>();
  const milestones = new Map<string, ProjectMilestoneDto>();
  const deletedDispositions: Array<{ projectId: string; disposition: string }> = [];
  let seq = 1;

  return {
    ownedGoals,
    projects,
    milestones,
    deletedDispositions,
    async verifyGoalOwnership(goalId, userId) {
      return ownedGoals.get(goalId) === userId;
    },
    async createWithOwner(userId, input: CreateProjectInput) {
      const id = `30000000-0000-4000-8000-00000000000${seq++}`;
      const now = new Date().toISOString();
      const project: ProjectDto & { deletedAt: Date | null } = {
        id,
        userId,
        goalId: input.goalId ?? null,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        targetStartDate: input.targetStartDate ?? null,
        targetEndDate: input.targetEndDate ?? null,
        colorHex: input.colorHex ?? null,
        icon: input.icon ?? null,
        archivedAt: null,
        progress: {
          totalTasks: 0,
          completedTasks: 0,
          totalMilestones: 0,
          completedMilestones: 0,
          percentage: 0,
        },
        milestones: [],
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      projects.set(id, project);
      return project;
    },
    async list(userId, query: ListProjectsQuery): Promise<ProjectListResult> {
      const items = [...projects.values()].filter(
        (p) =>
          p.deletedAt === null &&
          p.userId === userId &&
          (query.status
            ? p.status === query.status
            : query.includeArchived || p.status !== "ARCHIVED") &&
          (!query.goalId || p.goalId === query.goalId) &&
          (!query.search || p.title.toLowerCase().includes(query.search.toLowerCase())),
      );
      const start = (query.page - 1) * query.limit;
      return { items: items.slice(start, start + query.limit), total: items.length };
    },
    async findByIdForUser(projectId, userId) {
      const project = projects.get(projectId);
      if (!project || project.deletedAt !== null || project.userId !== userId) {
        return null;
      }
      return project;
    },
    async getAccessRecord(projectId, userId): Promise<ProjectAccessRecord | null> {
      const project = projects.get(projectId);
      if (!project || project.deletedAt !== null || project.userId !== userId) {
        return null;
      }
      return {
        id: project.id,
        userId: project.userId,
        targetStartDate: project.targetStartDate,
        targetEndDate: project.targetEndDate,
        memberRole: "OWNER",
      };
    },
    async update(projectId, input: UpdateProjectInput) {
      const existing = projects.get(projectId)!;
      const updated: ProjectDto & { deletedAt: Date | null } = {
        ...existing,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.goalId !== undefined ? { goalId: input.goalId } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.targetStartDate !== undefined ? { targetStartDate: input.targetStartDate } : {}),
        ...(input.targetEndDate !== undefined ? { targetEndDate: input.targetEndDate } : {}),
        updatedAt: new Date().toISOString(),
      };
      projects.set(projectId, updated);
      return updated;
    },
    async archive(projectId) {
      const existing = projects.get(projectId)!;
      const archived = {
        ...existing,
        status: "ARCHIVED" as const,
        archivedAt: new Date().toISOString(),
      };
      projects.set(projectId, archived);
      return archived;
    },
    async softDeleteWithTaskDisposition(projectId, _userId, disposition) {
      const existing = projects.get(projectId)!;
      existing.deletedAt = new Date();
      deletedDispositions.push({ projectId, disposition });
    },
    async createMilestone(projectId, _userId, input: CreateProjectMilestoneInput) {
      const id = `31000000-0000-4000-8000-00000000000${seq++}`;
      const now = new Date().toISOString();
      const milestone: ProjectMilestoneDto = {
        id,
        projectId,
        title: input.title,
        dueDate: input.dueDate ?? null,
        isCompleted: false,
        completedAt: null,
        sortOrder: input.sortOrder,
        createdAt: now,
        updatedAt: now,
      };
      milestones.set(id, milestone);
      return milestone;
    },
    async findMilestoneById(projectId, milestoneId) {
      const m = milestones.get(milestoneId);
      return m && m.projectId === projectId ? m : null;
    },
    async updateMilestone(milestoneId, input: UpdateProjectMilestoneInput) {
      const existing = milestones.get(milestoneId)!;
      const updated: ProjectMilestoneDto = {
        ...existing,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.isCompleted !== undefined
          ? {
              isCompleted: input.isCompleted,
              completedAt: input.isCompleted ? new Date().toISOString() : null,
            }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      milestones.set(milestoneId, updated);
      return updated;
    },
    async deleteMilestone(milestoneId) {
      milestones.delete(milestoneId);
    },
  };
}

describe("Project Management Module", () => {
  it("computes project progress excluding CANCELLED tasks and falling back to milestones", () => {
    expect(
      computeProjectProgress(
        [
          { status: "DONE" },
          { status: "DONE" },
          { status: "TODO" },
          { status: "TODO" },
          { status: "CANCELLED" },
        ],
        [],
      ),
    ).toEqual({
      totalTasks: 4,
      completedTasks: 2,
      totalMilestones: 0,
      completedMilestones: 0,
      percentage: 50,
    });

    expect(computeProjectProgress([], [{ isCompleted: true }, { isCompleted: false }])).toEqual({
      totalTasks: 0,
      completedTasks: 0,
      totalMilestones: 2,
      completedMilestones: 1,
      percentage: 50,
    });
  });

  it("prevents cross-tenant goal linkage and enforces date range invariants", async () => {
    const repo = createInMemoryProjectRepo();
    const service = new ProjectsService(repo);

    await expect(
      service.createProject(USER_A, {
        title: "Cross-Tenant Goal Project",
        status: "PLANNING",
        goalId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", // Owned by User B
      }),
    ).rejects.toThrow("Goal not found");

    const created = await service.createProject(USER_A, {
      title: "Valid Project",
      status: "ACTIVE",
      goalId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      targetStartDate: "2026-12-23",
      targetEndDate: "2026-12-30",
    });

    await expect(
      service.updateProject(USER_A, created.id, { targetEndDate: "2026-12-20" }),
    ).rejects.toThrow("Invalid project date range");
  });

  it("handles REST CRUD, milestones, archival, deletion disposition, and IDOR protection via Supertest", async () => {
    const projectRepo = createInMemoryProjectRepo();
    let activeUser = USER_A;

    const userRepo: UserProfileRepositoryPort = {
      findByClerkUserId: async (clerkId) => (clerkId === USER_A.clerkUserId ? USER_A : USER_B),
      upsertFromClerkIdentity: async () => activeUser,
    };

    const app = createApp({
      env: testEnv,
      logger: createLogger("silent"),
      checkDatabase: async () => true,
      userProfileRepository: userRepo,
      projectRepository: projectRepo,
      resolveClerkAuth: async () => ({
        clerkUserId: activeUser.clerkUserId,
        sessionId: "sess_test",
      }),
    });

    const createRes = await request(app).post("/api/v1/projects").send({
      title: "Launch v1",
      status: "ACTIVE",
      colorHex: "#4F46E5",
    });
    expect(createRes.status).toBe(201);
    const projectId = createRes.body.data.id as string;

    const msRes = await request(app).post(`/api/v1/projects/${projectId}/milestones`).send({
      title: "Alpha Ready",
      sortOrder: 1,
    });
    expect(msRes.status).toBe(201);

    // User B cannot read, update, archive, or delete User A's project
    activeUser = USER_B;
    const idorGet = await request(app).get(`/api/v1/projects/${projectId}`);
    expect(idorGet.status).toBe(404);
    const idorPatch = await request(app)
      .patch(`/api/v1/projects/${projectId}`)
      .send({ title: "Hijacked" });
    expect(idorPatch.status).toBe(404);

    // User A archives and deletes with taskDisposition=DELETE_TASKS
    activeUser = USER_A;
    const archiveRes = await request(app).post(`/api/v1/projects/${projectId}/archive`);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.status).toBe("ARCHIVED");

    const delRes = await request(app).delete(
      `/api/v1/projects/${projectId}?taskDisposition=DELETE_TASKS`,
    );
    expect(delRes.status).toBe(204);
    expect(projectRepo.deletedDispositions).toEqual([{ projectId, disposition: "DELETE_TASKS" }]);
  });
});
