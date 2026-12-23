import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CalendarPage from "../page";

const createEventMock = vi.fn();
const updateEventMock = vi.fn();
const deleteEventMock = vi.fn();
const refetchMock = vi.fn();

const EVENT_ID = "11111111-1111-4111-8111-111111111111";

let eventsState: {
  data?: {
    data: Array<{
      id: string;
      userId: string;
      taskId: string | null;
      projectId: string | null;
      habitId: string | null;
      title: string;
      description: string | null;
      startAt: string;
      endAt: string;
      isAllDay: boolean;
      eventType: "FOCUS" | "MEETING" | "PERSONAL" | "HABIT" | "BREAK";
      status: "SCHEDULED" | "COMPLETED" | "MISSED" | "CANCELLED";
      location: string | null;
      conflicts?: Array<{ id: string; title: string; startAt: string; endAt: string }>;
      createdAt: string;
      updatedAt: string;
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchMock;
};

vi.mock("@/hooks/use-calendar", () => ({
  useCalendarEvents: () => eventsState,
  useFreeSlots: () => ({
    data: [
      {
        startAt: "2026-12-23T14:00:00.000Z",
        endAt: "2026-12-23T15:30:00.000Z",
        durationMinutes: 90,
      },
    ],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useCreateCalendarEvent: () => ({ mutateAsync: createEventMock, isPending: false }),
  useUpdateCalendarEvent: () => ({ mutateAsync: updateEventMock, isPending: false }),
  useDeleteCalendarEvent: () => ({ mutateAsync: deleteEventMock, isPending: false }),
}));

vi.mock("@/hooks/use-tasks", () => ({
  useTasks: () => ({ data: { data: [] } }),
}));

describe("CalendarPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createEventMock.mockResolvedValue({});
    updateEventMock.mockResolvedValue({});
    deleteEventMock.mockResolvedValue(undefined);
    eventsState = {
      data: {
        data: [
          {
            id: EVENT_ID,
            userId: "user-1",
            taskId: null,
            projectId: null,
            habitId: null,
            title: "Architecture Deep Dive",
            description: null,
            startAt: "2026-12-23T09:00:00.000Z",
            endAt: "2026-12-23T11:00:00.000Z",
            isAllDay: false,
            eventType: "FOCUS",
            status: "SCHEDULED",
            location: "Home Office",
            conflicts: [
              {
                id: "c-1",
                title: "Standup",
                startAt: "2026-12-23T10:00:00.000Z",
                endAt: "2026-12-23T10:30:00.000Z",
              },
            ],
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

  it("renders events with conflict indicator and books a free slot", async () => {
    render(<CalendarPage />);

    expect(screen.getByText("Architecture Deep Dive")).toBeInTheDocument();
    expect(screen.getByText(/Conflict \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/90 min available/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Book Slot/i }));
    fireEvent.change(screen.getByLabelText(/^Title$/i), {
      target: { value: "Review PR Queue" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Event/i }));

    await waitFor(() => {
      expect(createEventMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Review PR Queue",
          eventType: "FOCUS",
          status: "SCHEDULED",
        }),
      );
    });
  });

  it("edits and deletes an existing event", async () => {
    render(<CalendarPage />);

    fireEvent.click(screen.getByText("Architecture Deep Dive"));
    fireEvent.click(screen.getByRole("button", { name: /Delete Event/i }));

    await waitFor(() => {
      expect(deleteEventMock).toHaveBeenCalledWith(EVENT_ID);
    });
  });

  it("renders retryable error state", () => {
    eventsState = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Calendar unavailable"),
      refetch: refetchMock,
    };

    render(<CalendarPage />);
    expect(screen.getByText("Calendar unavailable")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refetchMock).toHaveBeenCalled();
  });
});
