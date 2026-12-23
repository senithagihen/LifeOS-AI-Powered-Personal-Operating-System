import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OnboardingPage from "../page";

const replaceMock = vi.fn();
const refetchMock = vi.fn();
const mutateAsyncMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}));

let mockProfileState: {
  data: {
    id: string;
    displayName: string;
    timezone: string;
    onboardingCompleted: boolean;
  } | null;
  isError: boolean;
  error: Error | null;
  refetch: typeof refetchMock;
};

let mockMutationState: {
  mutateAsync: typeof mutateAsyncMock;
  isPending: boolean;
  error: Error | null;
};

vi.mock("@/hooks/use-user-profile", () => ({
  useUserProfile: () => mockProfileState,
  useCompleteOnboarding: () => mockMutationState,
}));

describe("OnboardingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockProfileState = {
      data: {
        id: "user-1",
        displayName: "Alex Rivera",
        timezone: "America/New_York",
        onboardingCompleted: false,
      },
      isError: false,
      error: null,
      refetch: refetchMock,
    };
    mutateAsyncMock.mockResolvedValue({});
    mockMutationState = {
      mutateAsync: mutateAsyncMock,
      isPending: false,
      error: null,
    };
  });

  it("validates step 1, advances through all 3 steps, and submits onboarding payload", async () => {
    render(<OnboardingPage />);

    expect(screen.getByText(/Step 1 of 3/i)).toBeInTheDocument();
    const displayNameInput = screen.getByLabelText(/Display name/i);
    expect(displayNameInput).toHaveValue("Alex Rivera");

    fireEvent.change(displayNameInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    await waitFor(() => {
      expect(screen.queryByText(/Step 2 of 3/i)).not.toBeInTheDocument();
    });

    fireEvent.change(displayNameInput, { target: { value: "Alex Rivera" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/Step 2 of 3/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Continue/i }));

    await waitFor(() => {
      expect(screen.getByText(/Step 3 of 3/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Creative" }));
    fireEvent.click(screen.getByRole("button", { name: /Complete setup/i }));

    await waitFor(() => {
      expect(mutateAsyncMock).toHaveBeenCalledWith(
        expect.objectContaining({
          displayName: "Alex Rivera",
          timezone: "America/New_York",
          focusAreas: expect.arrayContaining(["Work", "Health", "Creative"]),
        }),
      );
      expect(replaceMock).toHaveBeenCalledWith("/dashboard");
    });
  });

  it("redirects immediately to dashboard if onboarding is already completed", async () => {
    mockProfileState.data = {
      id: "user-1",
      displayName: "Alex Rivera",
      timezone: "UTC",
      onboardingCompleted: true,
    };

    render(<OnboardingPage />);

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/dashboard");
    });
  });

  it("shows error state with retry if profile fails to load", () => {
    mockProfileState = {
      data: null,
      isError: true,
      error: new Error("Network failure"),
      refetch: refetchMock,
    };

    render(<OnboardingPage />);

    expect(screen.getByText("Network failure")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(refetchMock).toHaveBeenCalled();
  });
});
