import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectDetailPage from "../[projectId]/page";
import ProjectsPage from "../page";

const pushMock = vi.fn();

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ projectId: "11111111-1111-4111-8111-111111111111" }),
  useRouter: () => ({ push: pushMock }),
}));

const createProjectMock = vi.fn();
const updateProjectMock = vi.fn();
const archiveProjectMock = vi.fn();
const deleteProjectMock = vi.fn();
const createMilestoneMock = vi.fn();
const updateMilestoneMock = vi.fn();
const deleteMilestoneMock = vi.fn();
const refetchProjectsMock = vi.fn();

const PROJECT_FIXTURE = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: "user-1",
  goalId: null,
  title: "LifeOS Web App",
  description: "Build web screens and tests",
  status: "ACTIVE" as const,
  targetStartDate: "2026-12-01",
  targetEndDate: "2026-12-31",
  colorHex: "#4F46E5",
  icon: null,
  archivedAt: null,
  progress: {
    totalTasks: 4,
    completedTasks: 2,
    totalMilestones: 1,
    completedMilestones: 0,
    percentage: 50,
  },
  milestones: [
    {
      id: "44444444-4444-4444-8444-444444444444",
      projectId: "11111111-1111-4111-8111-111111111111",
      title: "Core Screens Ready",
      dueDate: "2026-12-28",
      isCompleted: false,
      completedAt: null,
      sortOrder: 0,
      createdAt: "2026-12-23T00:00:00.000Z",
      updatedAt: "2026-12-23T00:00:00.000Z",
    },
  ],
  createdAt: "2026-12-23T00:00:00.000Z",
  updatedAt: "2026-12-23T00:00:00.000Z",
};

let projectsListState: {
  data?: { data: (typeof PROJECT_FIXTURE)[] };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchProjectsMock;
};

vi.mock("@/hooks/use-projects", () => ({
  useProjects: () => projectsListState,
  useProject: () => ({
    data: PROJECT_FIXTURE,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useCreateProject: () => ({ mutateAsync: createProjectMock, isPending: false, error: null }),
  useUpdateProject: () => ({ mutateAsync: updateProjectMock, isPending: false }),
  useArchiveProject: () => ({ mutateAsync: archiveProjectMock, isPending: false }),
  useDeleteProject: () => ({ mutateAsync: deleteProjectMock, isPending: false }),
  useCreateMilestone: () => ({ mutateAsync: createMilestoneMock, isPending: false }),
  useUpdateMilestone: () => ({ mutateAsync: updateMilestoneMock, isPending: false }),
  useDeleteMilestone: () => ({ mutateAsync: deleteMilestoneMock, isPending: false }),
}));

vi.mock("@/hooks/use-goals", () => ({
  useGoals: () => ({ data: { data: [] } }),
}));

vi.mock("@/hooks/use-tasks", () => ({
  useTasks: () => ({
    data: {
      data: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          userId: "user-1",
          projectId: PROJECT_FIXTURE.id,
          parentTaskId: null,
          title: "Implement Calendar View",
          description: null,
          status: "IN_PROGRESS",
          priority: "HIGH",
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
    refetch: vi.fn(),
  }),
  useCreateTask: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useUpdateTask: () => ({ mutateAsync: vi.fn(), isPending: false, error: null }),
  useDeleteTask: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock("@/hooks/use-notes", () => ({
  useNotes: () => ({
    data: {
      data: [
        {
          id: "55555555-5555-4555-8555-555555555555",
          title: "Architecture Spec",
          contentMarkdown: "Details",
          links: [{ id: "6", noteId: "555", targetType: "PROJECT", targetId: PROJECT_FIXTURE.id }],
        },
      ],
    },
    isLoading: false,
  }),
}));

describe("Projects screens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createProjectMock.mockResolvedValue({});
    deleteProjectMock.mockResolvedValue(undefined);
    createMilestoneMock.mockResolvedValue({});
    projectsListState = {
      data: { data: [PROJECT_FIXTURE] },
      isLoading: false,
      isError: false,
      error: null,
      refetch: refetchProjectsMock,
    };
  });

  it("renders project cards and creates a new project", async () => {
    render(<ProjectsPage />);

    expect(screen.getByText("LifeOS Web App")).toBeInTheDocument();
    expect(screen.getByText("50%")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /New Project/i }));
    fireEvent.change(screen.getByLabelText(/Project title/i), {
      target: { value: "Mobile Release v1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Project/i }));

    await waitFor(() => {
      expect(createProjectMock).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Mobile Release v1",
          status: "ACTIVE",
        }),
      );
    });
  });

  it("manages milestones, board view, linked notes, and project deletion with task disposition", async () => {
    render(<ProjectDetailPage />);

    expect(screen.getByText("Implement Calendar View")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Board view/i }));
    expect(screen.getByRole("heading", { name: "To Do" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Milestones/i }));
    expect(screen.getByText("Core Screens Ready")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Milestone title/i), {
      target: { value: "Production Deploy" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add Milestone/i }));

    await waitFor(() => {
      expect(createMilestoneMock).toHaveBeenCalledWith({
        projectId: PROJECT_FIXTURE.id,
        input: expect.objectContaining({ title: "Production Deploy" }),
      });
    });

    fireEvent.click(screen.getByRole("tab", { name: /Linked Notes/i }));
    expect(screen.getByText("Architecture Spec")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Delete/i }));

    await waitFor(() => {
      expect(deleteProjectMock).toHaveBeenCalledWith({
        projectId: PROJECT_FIXTURE.id,
        taskDisposition: "MOVE_TO_INBOX",
      });
      expect(pushMock).toHaveBeenCalledWith("/projects");
    });
  });
});
