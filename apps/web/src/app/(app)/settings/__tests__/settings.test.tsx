import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "../page";

const replaceMock = vi.fn();
const setThemeMock = vi.fn();
const updateProfileMock = vi.fn();
const exportDataMock = vi.fn();
const deleteAccountMock = vi.fn();
const updatePrefMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock }),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "light", setTheme: setThemeMock }),
}));

const PROFILE_FIXTURE = {
  id: "u-1",
  displayName: "Alex Rivera",
  timezone: "America/New_York",
  weekStartsOn: 1,
  workHoursStart: "09:00",
  workHoursEnd: "17:30",
  updatedAt: "2026-12-23T00:00:00.000Z",
};

const PREFS_FIXTURE = [
  {
    id: "p-1",
    userId: "u-1",
    type: "TASK_DUE",
    inAppEnabled: true,
    pushEnabled: false,
    leadTimeMinutes: 30,
    quietHoursStart: null,
    quietHoursEnd: null,
  },
];

vi.mock("@/hooks/use-user-profile", () => ({
  useUserProfile: () => ({
    data: PROFILE_FIXTURE,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useUpdateUserProfile: () => ({
    mutateAsync: updateProfileMock,
    isPending: false,
    error: null,
  }),
  useExportUserData: () => ({ mutateAsync: exportDataMock, isPending: false }),
  useDeleteUserAccount: () => ({ mutateAsync: deleteAccountMock, isPending: false }),
}));

vi.mock("@/hooks/use-notifications", () => ({
  useNotificationPreferences: () => ({
    data: PREFS_FIXTURE,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useUpdateNotificationPreference: () => ({ mutateAsync: updatePrefMock, isPending: false }),
}));

describe("SettingsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateProfileMock.mockResolvedValue({});
    exportDataMock.mockResolvedValue({ user: "u-1" });
    deleteAccountMock.mockResolvedValue(undefined);
    updatePrefMock.mockResolvedValue({});
  });

  it("updates profile, toggles theme, and updates notification preference", async () => {
    render(<SettingsPage />);

    const nameInput = screen.getByLabelText(/Display name/i);
    fireEvent.change(nameInput, { target: { value: "Alex Rivera Jr." } });
    fireEvent.click(screen.getByRole("button", { name: /Save Profile/i }));

    await waitFor(() => {
      expect(updateProfileMock).toHaveBeenCalledWith(
        expect.objectContaining({
          displayName: "Alex Rivera Jr.",
          timezone: "America/New_York",
        }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: /Dark/i }));
    expect(setThemeMock).toHaveBeenCalledWith("dark");

    fireEvent.click(screen.getByLabelText(/TASK_DUE push/i));
    await waitFor(() => {
      expect(updatePrefMock).toHaveBeenCalledWith({
        type: "TASK_DUE",
        input: { pushEnabled: true },
      });
    });
  });

  it("enforces DELETE confirmation before deleting account", async () => {
    render(<SettingsPage />);

    fireEvent.click(screen.getByRole("button", { name: /Delete Account/i }));
    fireEvent.change(screen.getByLabelText(/Confirm DELETE/i), { target: { value: "NO" } });
    fireEvent.click(screen.getByRole("button", { name: /Permanently Delete/i }));

    expect(
      screen.getByText(/Type "DELETE" in uppercase to confirm account deletion/i),
    ).toBeInTheDocument();
    expect(deleteAccountMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Confirm DELETE/i), { target: { value: "DELETE" } });
    fireEvent.click(screen.getByRole("button", { name: /Permanently Delete/i }));

    await waitFor(() => {
      expect(deleteAccountMock).toHaveBeenCalledWith("DELETE");
      expect(replaceMock).toHaveBeenCalledWith("/");
    });
  });
});
