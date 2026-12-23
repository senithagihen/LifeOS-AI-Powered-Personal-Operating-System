import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GoalsPage from "../page";

const createGoalMock = vi.fn();
const updateGoalMock = vi.fn();
const deleteGoalMock = vi.fn();
const logCheckInMock = vi.fn();
const refetchMock = vi.fn();

const GOAL_ID = "11111111-1111-4111-8111-111111111111";

const GOAL_FIXTURE = {
  id: GOAL_ID,
  userId: "user-1",
  title: "Run Half Marathon",
  motivation: "Stay energized",
  category: "HEALTH" as const,
  timeframe: "QUARTERLY" as const,
  targetDate: "2026-12-31",
  metricType: "NUMERIC" as const,
  startValue: 0,
  targetValue: 100,
  currentValue: 40,
  unit: "km",
  confidence: "ON_TRACK" as const,
  status: "ACTIVE" as const,
  progressPercentage: 40,
  linkedProjectCount: 1,
  linkedHabitCount: 2,
  checkIns: [
    {
      id: "ci-1",
      goalId: GOAL_ID,
      confidence: "ON_TRACK" as const,
      recordedValue: 40,
      note: "Completed 15km long run",
      localDate: "2026-12-20",
      createdAt: "2026-12-20T00:00:00.000Z",
    },
  ],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
};

let goalsState: {
  data?: { data: (typeof GOAL_FIXTURE)[] };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchMock;
};

vi.mock("@/hooks/use-goals", () => ({
  useGoals: () => goalsState,
  useGoal: () => ({ data: GOAL_FIXTURE, isLoading: false, refetch: vi.fn() }),
  useCreateGoal: () => ({ mutateAsync: createGoalMock, isPending: false, error: null }),
  useUpdateGoal: () => ({ mutateAsync: updateGoalMock, isPending: false }),
  useDeleteGoal: () => ({ mutateAsync: deleteGoalMock, isPending: false }),
  useLogGoalCheckIn: () => ({ mutateAsync: logCheckInMock, isPending: false }),
}));

describe("GoalsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createGoalMock.mockResolvedValue({});
    logCheckInMock.mockResolvedValue({});
    goalsState = {
      data: { data: [GOAL_FIXTURE] },
      isLoading: false,
      isError: false,
      error: null,
      refetch: refetchMock,
    };
  });

  it("renders goals with progress and creates a new goal", async () => {
    render(<GoalsPage />);

    expect(screen.getByText("Run Half Marathon")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /New Goal/i }));
    fireEvent.change(screen.getByLabelText(/Goal title/i), {
      target: { value: "Read 12 Technical Books" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Goal/i }));

    await waitFor(() => {
      expect(createGoalMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Read 12 Technical Books",
          metricType: "PROJECT_ROLLUP",
        }),
      );
    });
  });

  it("opens check-in modal, renders check-in history, and submits check-in", async () => {
    render(<GoalsPage />);

    fireEvent.click(screen.getByRole("button", { name: /Check-In & History/i }));
    expect(screen.getByText("Completed 15km long run")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Reflection note/i), {
      target: { value: "Feeling strong on tempo sessions" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Check-In/i }));

    await waitFor(() => {
      expect(logCheckInMock).toHaveBeenCalledWith({
        goalId: GOAL_ID,
        input: expect.objectContaining({
          confidence: "ON_TRACK",
          recordedValue: 40,
          note: "Feeling strong on tempo sessions",
        }),
      });
    });
  });

  it("renders retryable error state", () => {
    goalsState = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Goals fetch failed"),
      refetch: refetchMock,
    };

    render(<GoalsPage />);
    expect(screen.getByText("Goals fetch failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refetchMock).toHaveBeenCalled();
  });
});
