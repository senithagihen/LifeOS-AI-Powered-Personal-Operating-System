import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DashboardPage from "../page";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const createTaskMock = vi.fn();
const updateTaskMock = vi.fn();
const logHabitMock = vi.fn();
const tasksRefetchMock = vi.fn();

let tasksState: {
  data?: {
    data: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      estimatedMinutes?: number | null;
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof tasksRefetchMock;
};

let habitsState: {
  data?: {
    data: Array<{
      id: string;
      title: string;
      targetCountPerPeriod: number;
      stats: { completedToday: boolean; currentStreak: number; completionRate30d: number };
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: ReturnType<typeof vi.fn>;
};

let calendarState: {
  data?: {
    data: Array<{
      id: string;
      title: string;
      startAt: string;
      endAt: string;
      eventType: string;
      conflicts?: unknown[];
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: ReturnType<typeof vi.fn>;
};

let goalsState: {
  data?: {
    data: Array<{
      id: string;
      title: string;
      progressPercentage: number;
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: ReturnType<typeof vi.fn>;
};

vi.mock("@/hooks/use-user-profile", () => ({
  useUserProfile: () => ({
    data: { displayName: "Jordan", timezone: "UTC" },
  }),
}));

vi.mock("@/hooks/use-tasks", () => ({
  useTasks: () => tasksState,
  useCreateTask: () => ({ mutateAsync: createTaskMock, isPending: false }),
  useUpdateTask: () => ({ mutateAsync: updateTaskMock, isPending: false }),
}));

vi.mock("@/hooks/use-habits", () => ({
  useHabits: () => habitsState,
  useLogHabitCheckIn: () => ({ mutateAsync: logHabitMock, isPending: false }),
}));

vi.mock("@/hooks/use-calendar", () => ({
  useCalendarEvents: () => calendarState,
}));

vi.mock("@/hooks/use-goals", () => ({
  useGoals: () => goalsState,
}));

describe("DashboardPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createTaskMock.mockResolvedValue({});
    updateTaskMock.mockResolvedValue({});
    logHabitMock.mockResolvedValue({});

    tasksState = {
      data: {
        data: [
          {
            id: "task-1",
            title: "Ship quarterly architecture review",
            status: "TODO",
            priority: "HIGH",
            estimatedMinutes: 45,
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: tasksRefetchMock,
    };

    habitsState = {
      data: {
        data: [
          {
            id: "habit-1",
            title: "Morning Mobility",
            targetCountPerPeriod: 1,
            stats: { completedToday: false, currentStreak: 4, completionRate30d: 82 },
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };

    calendarState = {
      data: {
        data: [
          {
            id: "ev-1",
            title: "Deep Work Block",
            startAt: "2026-12-23T09:00:00.000Z",
            endAt: "2026-12-23T11:00:00.000Z",
            eventType: "DEEP_WORK",
            conflicts: [],
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };

    goalsState = {
      data: {
        data: [{ id: "goal-1", title: "Publish v1.0", progressPercentage: 65 }],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    };
  });

  it("renders tasks, habits, schedule, and goals from API hooks", () => {
    render(<DashboardPage />);

    expect(screen.getByText(/Today, Jordan/i)).toBeInTheDocument();
    expect(screen.getByText("Ship quarterly architecture review")).toBeInTheDocument();
    expect(screen.getByText("Morning Mobility")).toBeInTheDocument();
    expect(screen.getByText("Deep Work Block")).toBeInTheDocument();
    expect(screen.getByText("Publish v1.0")).toBeInTheDocument();
    expect(screen.getByText("65%")).toBeInTheDocument();
  });

  it("supports quick-adding a task, toggling task done, and logging a habit", async () => {
    render(<DashboardPage />);

    const input = screen.getByLabelText(/Add a task for today/i);
    fireEvent.change(input, { target: { value: "Review PR #42" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/i }));

    await waitFor(() => {
      expect(createTaskMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Review PR #42",
          status: "TODO",
          priority: "MEDIUM",
        }),
      );
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Mark Ship quarterly architecture review as done/i }),
    );
    await waitFor(() => {
      expect(updateTaskMock).toHaveBeenCalledWith({
        taskId: "task-1",
        input: { status: "DONE" },
      });
    });

    fireEvent.click(screen.getByRole("button", { name: /Morning Mobility/i }));
    await waitFor(() => {
      expect(logHabitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          habitId: "habit-1",
          input: { completedCount: 1, isCompleted: true },
        }),
      );
    });
  });

  it("renders empty states and retryable error states", () => {
    tasksState = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Failed to load today tasks"),
      refetch: tasksRefetchMock,
    };
    habitsState.data = { data: [] };
    calendarState.data = { data: [] };
    goalsState.data = { data: [] };

    render(<DashboardPage />);

    expect(screen.getByText("Failed to load today tasks")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(tasksRefetchMock).toHaveBeenCalled();

    expect(screen.getByText("No active habits yet")).toBeInTheDocument();
    expect(screen.getByText("No blocks scheduled today")).toBeInTheDocument();
    expect(screen.getByText("No active goals")).toBeInTheDocument();
  });
});
