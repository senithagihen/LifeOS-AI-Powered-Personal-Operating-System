import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AnalyticsPage from "../page";

const useAnalyticsSpy = vi.fn();
const refetchMock = vi.fn();

let analyticsState: {
  data?: {
    period: { range: "7d" | "30d" | "90d"; fromDate: string; toDate: string; timezone: string };
    tasks: { planned: number; completed: number; completionRate: number; overdue: number };
    calendar: {
      scheduledMinutes: number;
      completedMinutes: number;
      minutesByType: {
        FOCUS: number;
        MEETING: number;
        PERSONAL: number;
        HABIT: number;
        BREAK: number;
      };
    };
    habits: { activeCount: number; completedLogsInPeriod: number; adherenceRate: number };
    goals: {
      activeCount: number;
      achievedCount: number;
      byConfidence: { ON_TRACK: number; AT_RISK: number; OFF_TRACK: number };
    };
    projects: { activeCount: number; completedCount: number };
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchMock;
};

vi.mock("@/hooks/use-analytics", () => ({
  useAnalyticsSummary: (query: unknown) => {
    useAnalyticsSpy(query);
    return analyticsState;
  },
}));

describe("AnalyticsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    analyticsState = {
      data: {
        period: { range: "7d", fromDate: "2026-12-16", toDate: "2026-12-23", timezone: "UTC" },
        tasks: { planned: 20, completed: 15, completionRate: 75, overdue: 2 },
        calendar: {
          scheduledMinutes: 600,
          completedMinutes: 480,
          minutesByType: { FOCUS: 360, MEETING: 120, PERSONAL: 60, HABIT: 30, BREAK: 30 },
        },
        habits: { activeCount: 4, completedLogsInPeriod: 22, adherenceRate: 79 },
        goals: {
          activeCount: 3,
          achievedCount: 1,
          byConfidence: { ON_TRACK: 2, AT_RISK: 1, OFF_TRACK: 0 },
        },
        projects: { activeCount: 2, completedCount: 1 },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: refetchMock,
    };
  });

  it("renders analytics metrics and switches range tabs", () => {
    render(<AnalyticsPage />);

    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText("8.0h")).toBeInTheDocument();
    expect(screen.getByText("79%")).toBeInTheDocument();
    expect(screen.getByText("3 active goals")).toBeInTheDocument();
    expect(screen.getByText(/6\.0h \(60%\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Last 30 Days/i }));
    expect(useAnalyticsSpy).toHaveBeenLastCalledWith({ range: "30d" });
  });

  it("renders retryable error state", () => {
    analyticsState = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Analytics service down"),
      refetch: refetchMock,
    };

    render(<AnalyticsPage />);
    expect(screen.getByText("Analytics service down")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refetchMock).toHaveBeenCalled();
  });
});
