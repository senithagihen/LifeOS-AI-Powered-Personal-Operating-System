import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotesPage from "../page";

const createNoteMock = vi.fn();
const updateNoteMock = vi.fn();
const deleteNoteMock = vi.fn();
const restoreNoteMock = vi.fn();
const linkEntityMock = vi.fn();
const unlinkEntityMock = vi.fn();
const refetchMock = vi.fn();

const NOTE_ID = "11111111-1111-4111-8111-111111111111";
const PROJECT_ID = "22222222-2222-4222-8222-222222222222";

let notesState: {
  data?: {
    data: Array<{
      id: string;
      userId: string;
      title: string;
      contentMarkdown: string;
      folder: string | null;
      isPinned: boolean;
      isArchived: boolean;
      deletedAt: string | null;
      tags: Array<{ id: string; name: string; slug: string; colorHex: string | null }>;
      links: Array<{
        id: string;
        noteId: string;
        targetType: "TASK" | "PROJECT" | "GOAL";
        targetId: string;
        createdAt: string;
      }>;
      createdAt: string;
      updatedAt: string;
    }>;
  };
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchMock;
};

vi.mock("@/hooks/use-notes", () => ({
  useNotes: () => notesState,
  useNoteTags: () => ({
    data: [{ id: "t-1", name: "architecture", slug: "architecture", colorHex: null }],
  }),
  useCreateNote: () => ({ mutateAsync: createNoteMock, isPending: false }),
  useUpdateNote: () => ({ mutateAsync: updateNoteMock, isPending: false }),
  useDeleteNote: () => ({ mutateAsync: deleteNoteMock, isPending: false }),
  useRestoreNote: () => ({ mutateAsync: restoreNoteMock, isPending: false }),
  useLinkNoteEntity: () => ({ mutateAsync: linkEntityMock, isPending: false }),
  useUnlinkNoteEntity: () => ({ mutateAsync: unlinkEntityMock, isPending: false }),
}));

vi.mock("@/hooks/use-tasks", () => ({
  useTasks: () => ({ data: { data: [] } }),
}));

vi.mock("@/hooks/use-projects", () => ({
  useProjects: () => ({
    data: { data: [{ id: PROJECT_ID, title: "LifeOS Core" }] },
  }),
}));

vi.mock("@/hooks/use-goals", () => ({
  useGoals: () => ({ data: { data: [] } }),
}));

describe("NotesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createNoteMock.mockResolvedValue({ id: "new-note" });
    updateNoteMock.mockResolvedValue({});
    linkEntityMock.mockResolvedValue({});
    notesState = {
      data: {
        data: [
          {
            id: NOTE_ID,
            userId: "user-1",
            title: "System Design Notes",
            contentMarkdown: "# Architecture\nModular monolith details",
            folder: "Engineering",
            isPinned: true,
            isArchived: false,
            deletedAt: null,
            tags: [{ id: "t-1", name: "architecture", slug: "architecture", colorHex: null }],
            links: [],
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

  it("renders note editor, toggles preview, saves updates, and links to a project", async () => {
    render(<NotesPage />);

    expect(screen.getByDisplayValue("System Design Notes")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Preview/i }));
    expect(screen.getByRole("heading", { name: "Architecture" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Edit/i }));
    fireEvent.change(screen.getByLabelText(/^Title$/i), {
      target: { value: "System Design Notes v2" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Note/i }));

    await waitFor(() => {
      expect(updateNoteMock).toHaveBeenCalledWith({
        noteId: NOTE_ID,
        input: expect.objectContaining({
          title: "System Design Notes v2",
          folder: "Engineering",
          tags: ["architecture"],
        }),
      });
    });

    fireEvent.change(screen.getByLabelText(/Entity type to link/i), {
      target: { value: "PROJECT" },
    });
    fireEvent.change(screen.getByLabelText(/Entity target to link/i), {
      target: { value: PROJECT_ID },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Link$/i }));

    await waitFor(() => {
      expect(linkEntityMock).toHaveBeenCalledWith({
        noteId: NOTE_ID,
        input: { targetType: "PROJECT", targetId: PROJECT_ID },
      });
    });
  });

  it("creates a new note and handles retryable error state", async () => {
    render(<NotesPage />);
    fireEvent.click(screen.getByRole("button", { name: /New Note/i }));

    await waitFor(() => {
      expect(createNoteMock).toHaveBeenCalledWith(
        expect.objectContaining({ title: "Untitled Note" }),
      );
    });

    notesState = {
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error("Notes unavailable"),
      refetch: refetchMock,
    };

    render(<NotesPage />);
    expect(screen.getByText("Notes unavailable")).toBeInTheDocument();
  });
});
