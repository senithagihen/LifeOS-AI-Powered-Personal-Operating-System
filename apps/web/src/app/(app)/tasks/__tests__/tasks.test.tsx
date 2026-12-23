import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TasksPage from "../page";

const createTaskMock = vi.fn();
const updateTaskMock = vi.fn();
const bulkUpdateTasksMock = vi.fn();
const deleteTaskMock = vi.fn();
const refetchMock = vi.fn();
const useTasksSpy = vi.fn();

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const TASK_1_ID = "22222222-2222-4222-8222-222222222222";
const TASK_2_ID = "33333333-3333-4333-8333-333333333333";

let tasksResult: {
  data?: {
    data: Array<{
      id: string;
      userId: string;
      projectId: string | null;
      parentTaskId: string | null;
      title: string;
      description: string | null;
      status: "TODO" | "IN_PROGRESS" | "DONE" | "CANCELLED";
      priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
      dueAt: string | null;
      scheduledDate: string | null;
      estimatedMinutes: number | null;
      completedAt: string | null;
      tags: string[];
      sortOrder: number;
      subtaskStats?: { total: number; completed: number };
      createdAt: string;
      updatedAt: string;
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchMock;
};

vi.mock("@/hooks/use-projects", () => ({
  useProjects: () => ({
    data: {
      data: [{ id: PROJECT_ID, title: "LifeOS v1", status: "ACTIVE" }],
    },
  }),
}));

vi.mock("@/hooks/use-tasks", () => ({
  useTasks: (query: unknown) => {
    useTasksSpy(query);
    return tasksResult;
  },
  useCreateTask: () => ({ mutateAsync: createTaskMock, isPending: false, error: null }),
  useUpdateTask: () => ({ mutateAsync: updateTaskMock, isPending: false, error: null }),
  useBulkUpdateTasks: () => ({ mutateAsync: bulkUpdateTasksMock, isPending: false }),
  useDeleteTask: () => ({ mutateAsync: deleteTaskMock, isPending: false }),
}));

describe("TasksPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createTaskMock.mockResolvedValue({});
    updateTaskMock.mockResolvedValue({});
    bulkUpdateTasksMock.mockResolvedValue({ updatedCount: 1 });
    deleteTaskMock.mockResolvedValue(undefined);

    tasksResult = {
      data: {
        data: [
          {
            id: TASK_1_ID,
            userId: "user-1",
            projectId: PROJECT_ID,
            parentTaskId: null,
            title: "Design Task List View",
            description: "Add filters and bulk updates",
            status: "TODO",
            priority: "HIGH",
            dueAt: "2026-12-24T17:00:00.000Z",
            scheduledDate: null,
            estimatedMinutes: 60,
            completedAt: null,
            tags: ["frontend"],
            sortOrder: 0,
            subtaskStats: { total: 1, completed: 0 },
            createdAt: "2026-12-23T00:00:00.000Z",
            updatedAt: "2026-12-23T00:00:00.000Z",
          },
          {
            id: TASK_2_ID,
            userId: "user-1",
            projectId: PROJECT_ID,
            parentTaskId: TASK_1_ID,
            title: "Write subtask specs",
            description: null,
            status: "TODO",
            priority: "MEDIUM",
            dueAt: null,
            scheduledDate: null,
            estimatedMinutes: null,
            completedAt: null,
            tags: [],
            sortOrder: 0,
            createdAt: "2026-12-23T00:00:00.000Z",
            updatedAt: "2026-12-23T00:00:00.000Z",
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: refetchMock,
    };
  });

  it("renders tasks, switches views, and updates filters", () => {
    render(<TasksPage />);

    expect(screen.getByText("Design Task List View")).toBeInTheDocument();
    expect(screen.getAllByText("LifeOS v1").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("Write subtask specs")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Today" }));
    expect(useTasksSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: "today", includeSubtasks: true }),
    );
  });

  it("creates a task via the dialog form and runs bulk completion", async () => {
    render(<TasksPage />);

    fireEvent.click(screen.getByRole("button", { name: /New Task/i }));
    fireEvent.change(screen.getByLabelText(/^Title$/i), {
      target: { value: "Verify API pagination" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Task/i }));

    await waitFor(() => {
      expect(createTaskMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Verify API pagination",
          status: "TODO",
          priority: "MEDIUM",
        }),
      );
    });

    fireEvent.click(screen.getByLabelText(/Select Design Task List View/i));
    fireEvent.click(screen.getByRole("button", { name: /Mark Done/i }));

    await waitFor(() => {
      expect(bulkUpdateTasksMock).toHaveBeenCalledWith({
        taskIds: [TASK_1_ID],
        status: "DONE",
      });
    });
  });

  it("opens task details dialog to edit task and create subtask", async () => {
    render(<TasksPage />);

    fireEvent.click(screen.getByText("Design Task List View"));
    expect(screen.getByText("Task Details")).toBeInTheDocument();
    expect(screen.getByText("Write subtask specs")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Add a subtask/i), {
      target: { value: "Add keyboard accessibility" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

    await waitFor(() => {
      expect(createTaskMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Add keyboard accessibility",
          parentTaskId: TASK_1_ID,
        }),
      );
    });
  });

  it("shows empty and retryable error states", () => {
    tasksResult = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Unable to fetch tasks"),
      refetch: refetchMock,
    };

    render(<TasksPage />);
    expect(screen.getByText("Unable to fetch tasks")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refetchMock).toHaveBeenCalled();
  });
});
