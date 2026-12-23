import type {
  BulkUpdateTasksInput,
  CreateTaskInput,
  ListTasksQuery,
  TaskDto,
  UpdateTaskInput,
} from "@lifeos/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../../app.js";
import { parseEnv } from "../../../config/env.js";
import { createLogger } from "../../../config/logger.js";
import type { UserProfileRepositoryPort } from "../../../repositories/user-profile.repository.js";
import type { AuthenticatedUserContext } from "../../../types/auth.types.js";
import type {
  TaskExistingRecord,
  TaskListResult,
  TaskParentCheck,
  TaskRepositoryPort,
} from "../tasks.repository.js";
import { TasksService } from "../tasks.service.js";

const testEnv = parseEnv({ NODE_ENV: "test" });

const USER_A: AuthenticatedUserContext = {
  userId: "11111111-1111-4111-8111-111111111111",
  clerkUserId: "clerk_user_a",
  email: "a@lifeos.dev",
  displayName: "User A",
  role: "USER",
  timezone: "America/New_York",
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

function createInMemoryTaskRepo(): TaskRepositoryPort & {
  ownedProjects: Map<string, string>;
  tasks: Map<string, TaskDto & { deletedAt: Date | null }>;
} {
  const ownedProjects = new Map<string, string>([
    ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", USER_A.userId],
    ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", USER_B.userId],
  ]);
  const tasks = new Map<string, TaskDto & { deletedAt: Date | null }>();
  let seq = 1;

  return {
    ownedProjects,
    tasks,
    async verifyProjectWriteAccess(projectId, userId) {
      return ownedProjects.get(projectId) === userId;
    },
    async findParentForUser(parentTaskId, userId): Promise<TaskParentCheck | null> {
      const t = tasks.get(parentTaskId);
      if (!t || t.deletedAt !== null || t.userId !== userId) {
        return null;
      }
      return { id: t.id, userId: t.userId, projectId: t.projectId, parentTaskId: t.parentTaskId };
    },
    async create(userId, input: CreateTaskInput, resolvedProjectId) {
      const id = `40000000-0000-4000-8000-00000000000${seq++}`;
      const now = new Date().toISOString();
      const task: TaskDto & { deletedAt: Date | null } = {
        id,
        userId,
        projectId: resolvedProjectId,
        parentTaskId: input.parentTaskId ?? null,
        title: input.title,
        description: input.description ?? null,
        status: input.status,
        priority: input.priority,
        dueAt: input.dueAt ?? null,
        scheduledDate: input.scheduledDate ?? null,
        estimatedMinutes: input.estimatedMinutes ?? null,
        completedAt: input.status === "DONE" ? now : null,
        tags: input.tags,
        sortOrder: input.sortOrder,
        subtaskStats: { total: 0, completed: 0 },
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      tasks.set(id, task);
      return task;
    },
    async list(userId, _tz, query: ListTasksQuery): Promise<TaskListResult> {
      let items = [...tasks.values()].filter(
        (t) =>
          t.deletedAt === null &&
          t.userId === userId &&
          (query.includeSubtasks || t.parentTaskId === null),
      );
      if (query.view === "inbox") {
        items = items.filter((t) => t.projectId === null && t.dueAt === null);
      } else if (query.view === "completed") {
        items = items.filter((t) => t.status === "DONE");
      }
      if (query.priority) {
        items = items.filter((t) => t.priority === query.priority);
      }
      if (query.status) {
        items = items.filter((t) => t.status === query.status);
      }
      const start = (query.page - 1) * query.limit;
      return { items: items.slice(start, start + query.limit), total: items.length };
    },
    async findByIdForUser(taskId, userId) {
      const t = tasks.get(taskId);
      return t && t.deletedAt === null && t.userId === userId ? t : null;
    },
    async findExistingForUser(taskId, userId): Promise<TaskExistingRecord | null> {
      const t = tasks.get(taskId);
      if (!t || t.deletedAt !== null || t.userId !== userId) {
        return null;
      }
      return {
        id: t.id,
        userId: t.userId,
        status: t.status,
        completedAt: t.completedAt ? new Date(t.completedAt) : null,
      };
    },
    async update(taskId, _userId, input: UpdateTaskInput, completedAtUpdate) {
      const existing = tasks.get(taskId)!;
      const updated: TaskDto & { deletedAt: Date | null } = {
        ...existing,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...(completedAtUpdate !== undefined
          ? { completedAt: completedAtUpdate ? completedAtUpdate.toISOString() : null }
          : {}),
        updatedAt: new Date().toISOString(),
      };
      tasks.set(taskId, updated);
      return updated;
    },
    async bulkUpdateForUser(userId, input: BulkUpdateTasksInput) {
      const owned = input.taskIds.filter((id) => {
        const t = tasks.get(id);
        return t && t.deletedAt === null && t.userId === userId;
      });
      if (owned.length !== input.taskIds.length) {
        return { updatedCount: -1 };
      }
      for (const id of owned) {
        const t = tasks.get(id)!;
        if (input.status) t.status = input.status;
        if (input.priority) t.priority = input.priority;
      }
      return { updatedCount: owned.length };
    },
    async softDeleteWithSubtasksAndUnlink(taskId, userId) {
      const now = new Date();
      for (const t of tasks.values()) {
        if (t.userId === userId && (t.id === taskId || t.parentTaskId === taskId)) {
          t.deletedAt = now;
        }
      }
    },
  };
}

describe("Task Management Module", () => {
  it("enforces 1-level subtask nesting, project ownership, and completedAt transitions", async () => {
    const repo = createInMemoryTaskRepo();
    const service = new TasksService(repo);

    await expect(
      service.createTask(USER_A, {
        title: "Cross-tenant project task",
        status: "TODO",
        priority: "MEDIUM",
        projectId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        tags: [],
        sortOrder: 0,
      }),
    ).rejects.toThrow("Project not found");

    const parent = await service.createTask(USER_A, {
      title: "Parent Task",
      status: "TODO",
      priority: "HIGH",
      projectId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      tags: ["core"],
      sortOrder: 0,
    });

    const subtask = await service.createTask(USER_A, {
      title: "Level 1 Subtask",
      status: "TODO",
      priority: "MEDIUM",
      parentTaskId: parent.id,
      tags: [],
      sortOrder: 0,
    });
    expect(subtask.projectId).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");

    // 2nd-level subtask nesting must fail
    await expect(
      service.createTask(USER_A, {
        title: "Level 2 Subtask",
        status: "TODO",
        priority: "LOW",
        parentTaskId: subtask.id,
        tags: [],
        sortOrder: 0,
      }),
    ).rejects.toThrow("Subtasks cannot be nested more than 1 level");

    const completed = await service.updateTask(USER_A, parent.id, { status: "DONE" });
    expect(completed.completedAt).not.toBeNull();

    const reopened = await service.updateTask(USER_A, parent.id, { status: "TODO" });
    expect(reopened.completedAt).toBeNull();
  });

  it("handles REST CRUD, bulk updates, inbox filtering, soft delete cascade, and IDOR isolation", async () => {
    const taskRepo = createInMemoryTaskRepo();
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
      taskRepository: taskRepo,
      resolveClerkAuth: async () => ({
        clerkUserId: activeUser.clerkUserId,
        sessionId: "sess_test",
      }),
    });

    const t1 = await request(app).post("/api/v1/tasks").send({
      title: "Inbox Item",
      priority: "HIGH",
      estimatedMinutes: 30,
    });
    expect(t1.status).toBe(201);
    const taskId = t1.body.data.id as string;

    const listRes = await request(app).get("/api/v1/tasks?view=inbox&priority=HIGH");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.meta.pagination.total).toBe(1);

    // User B cannot access or bulk-update User A's task
    activeUser = USER_B;
    const idorGet = await request(app).get(`/api/v1/tasks/${taskId}`);
    expect(idorGet.status).toBe(404);
    const idorBulk = await request(app)
      .patch("/api/v1/tasks/bulk")
      .send({ taskIds: [taskId], status: "DONE" });
    expect(idorBulk.status).toBe(404);

    // User A bulk updates and deletes
    activeUser = USER_A;
    const bulkRes = await request(app)
      .patch("/api/v1/tasks/bulk")
      .send({ taskIds: [taskId], status: "DONE" });
    expect(bulkRes.status).toBe(200);
    expect(bulkRes.body.data.updatedCount).toBe(1);

    const delRes = await request(app).delete(`/api/v1/tasks/${taskId}`);
    expect(delRes.status).toBe(204);
    expect(taskRepo.tasks.get(taskId)?.deletedAt).not.toBeNull();
  });
});
