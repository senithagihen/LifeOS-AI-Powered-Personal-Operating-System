import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HabitsPage from "../page";

const createHabitMock = vi.fn();
const updateHabitMock = vi.fn();
const deleteHabitMock = vi.fn();
const logHabitMock = vi.fn();
const refetchMock = vi.fn();

const HABIT_1_ID = "11111111-1111-4111-8111-111111111111";
const HABIT_2_ID = "22222222-2222-4222-8222-222222222222";

let habitsState: {
  data?: {
    data: Array<{
      id: string;
      userId: string;
      goalId: string | null;
      title: string;
      description: string | null;
      frequencyType: "DAILY" | "SPECIFIC_DAYS" | "WEEKLY_COUNT";
      targetDaysOfWeek: number[];
      targetCountPerPeriod: number;
      unit: string | null;
      preferredWindow: "MORNING" | "AFTERNOON" | "EVENING" | "ANYTIME";
      isArchived: boolean;
      stats: {
        currentStreak: number;
        longestStreak: number;
        completionRate30d: number;
        completedToday: boolean;
        todayCount: number;
      };
      createdAt: string;
      updatedAt: string;
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchMock;
};

vi.mock("@/hooks/use-user-profile", () => ({
  useUserProfile: () => ({ data: { timezone: "UTC" } }),
}));

vi.mock("@/hooks/use-goals", () => ({
  useGoals: () => ({ data: { data: [] } }),
}));

vi.mock("@/hooks/use-habits", () => ({
  useHabits: () => habitsState,
  useHabitLogs: () => ({ data: [], isLoading: false }),
  useCreateHabit: () => ({ mutateAsync: createHabitMock, isPending: false, error: null }),
  useUpdateHabit: () => ({ mutateAsync: updateHabitMock, isPending: false }),
  useDeleteHabit: () => ({ mutateAsync: deleteHabitMock, isPending: false }),
  useLogHabitCheckIn: () => ({ mutateAsync: logHabitMock, isPending: false }),
}));

describe("HabitsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createHabitMock.mockResolvedValue({});
    logHabitMock.mockResolvedValue({});
    habitsState = {
      data: {
        data: [
          {
            id: HABIT_1_ID,
            userId: "user-1",
            goalId: null,
            title: "Read 20 Pages",
            description: null,
            frequencyType: "DAILY",
            targetDaysOfWeek: [],
            targetCountPerPeriod: 1,
            unit: null,
            preferredWindow: "EVENING",
            isArchived: false,
            stats: {
              currentStreak: 5,
              longestStreak: 12,
              completionRate30d: 85,
              completedToday: false,
              todayCount: 0,
            },
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-23T00:00:00.000Z",
          },
          {
            id: HABIT_2_ID,
            userId: "user-1",
            goalId: null,
            title: "Hydration",
            description: null,
            frequencyType: "DAILY",
            targetDaysOfWeek: [],
            targetCountPerPeriod: 4,
            unit: "bottles",
            preferredWindow: "ANYTIME",
            isArchived: false,
            stats: {
              currentStreak: 2,
              longestStreak: 7,
              completionRate30d: 70,
              completedToday: false,
              todayCount: 2,
            },
            createdAt: "2026-12-01T00:00:00.000Z",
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

  it("toggles boolean habit, increments counted habit, and creates a habit", async () => {
    render(<HabitsPage />);

    expect(screen.getByText("Read 20 Pages")).toBeInTheDocument();
    expect(screen.getByText("2/4")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Toggle Read 20 Pages for today/i }));
    await waitFor(() => {
      expect(logHabitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          habitId: HABIT_1_ID,
          input: { completedCount: 1, isCompleted: true },
        }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Increase count for Hydration/i }));
    await waitFor(() => {
      expect(logHabitMock).toHaveBeenCalledWith(
        expect.objectContaining({
          habitId: HABIT_2_ID,
          input: { completedCount: 3, isCompleted: false },
        }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /New Habit/i }));
    fireEvent.change(screen.getByLabelText(/Habit title/i), {
      target: { value: "Strength Training" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Habit/i }));

    await waitFor(() => {
      expect(createHabitMock).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Strength Training", frequencyType: "DAILY" }),
      );
    });
  });

  it("renders retryable error state", () => {
    habitsState = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Habits failed"),
      refetch: refetchMock,
    };

    render(<HabitsPage />);
    expect(screen.getByText("Habits failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refetchMock).toHaveBeenCalled();
  });
});
