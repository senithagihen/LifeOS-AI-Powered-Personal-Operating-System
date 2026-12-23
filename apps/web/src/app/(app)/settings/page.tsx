"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  DeleteAccountSchema,
  UpdateUserProfileSchema,
  type NotificationType,
  type UpdateUserProfileInput,
} from "@lifeos/shared";
import { Bell, Download, Loader2, Monitor, Moon, Sun, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import * as React from "react";
import { useForm } from "react-hook-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CardListSkeleton } from "@/components/ui/skeleton";
import { ErrorState, PageHeader } from "@/components/ui/states";
import {
  useNotificationPreferences,
  useUpdateNotificationPreference,
} from "@/hooks/use-notifications";
import {
  useDeleteUserAccount,
  useExportUserData,
  useUpdateUserProfile,
  useUserProfile,
} from "@/hooks/use-user-profile";
import { cn } from "@/lib/cn";

export default function SettingsPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const profileQuery = useUserProfile();
  const updateProfile = useUpdateUserProfile();
  const exportData = useExportUserData();
  const deleteAccount = useDeleteUserAccount();
  const prefsQuery = useNotificationPreferences();
  const updatePref = useUpdateNotificationPreference();

  const [savedMessage, setSavedMessage] = React.useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateUserProfileInput>({
    resolver: zodResolver(UpdateUserProfileSchema),
    defaultValues: {
      displayName: "",
      timezone: "UTC",
      weekStartsOn: 1,
      workHoursStart: "09:00",
      workHoursEnd: "17:30",
    },
  });

  const lastSyncedProfileKey = React.useRef<string | null>(null);

  React.useEffect(() => {
    const profile = profileQuery.data;
    if (!profile) return;
    const syncKey = `${profile.id}:${profile.updatedAt}`;
    if (lastSyncedProfileKey.current === syncKey) return;
    lastSyncedProfileKey.current = syncKey;
    reset({
      displayName: profile.displayName,
      timezone: profile.timezone,
      weekStartsOn: profile.weekStartsOn,
      workHoursStart: profile.workHoursStart,
      workHoursEnd: profile.workHoursEnd,
    });
  }, [profileQuery.data, reset]);

  const onSaveProfile = async (values: UpdateUserProfileInput) => {
    setSavedMessage(null);
    await updateProfile.mutateAsync(values);
    setSavedMessage("Profile and schedule settings saved.");
  };

  const handleExport = async () => {
    const payload = await exportData.mutateAsync();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lifeos-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleTogglePref = async (
    type: NotificationType,
    patch: { inAppEnabled?: boolean; pushEnabled?: boolean },
  ) => {
    await updatePref.mutateAsync({ type, input: patch });
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = DeleteAccountSchema.safeParse({ confirmText: deleteConfirm });
    if (!parsed.success) {
      setDeleteError('Type "DELETE" in uppercase to confirm account deletion.');
      return;
    }
    setDeleteError(null);
    await deleteAccount.mutateAsync("DELETE");
    setDeleteOpen(false);
    router.replace("/");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage profile preferences, working hours, theme, notifications, and account data."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Profile & Schedule */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Profile & Working Rhythm</CardTitle>
            <CardDescription>
              Used for Today filters, habit streaks, and calendar free-slot availability.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {profileQuery.isLoading ? (
              <CardListSkeleton rows={3} />
            ) : profileQuery.isError ? (
              <ErrorState
                message={profileQuery.error.message}
                onRetry={() => void profileQuery.refetch()}
              />
            ) : (
              <form onSubmit={handleSubmit(onSaveProfile)} className="space-y-4">
                <div>
                  <label
                    htmlFor="settings-name"
                    className="mb-1 block text-xs font-medium text-ink-secondary"
                  >
                    Display name
                  </label>
                  <Input
                    id="settings-name"
                    aria-invalid={Boolean(errors.displayName)}
                    {...register("displayName")}
                  />
                  {errors.displayName ? (
                    <p className="mt-1 text-xs text-danger">{errors.displayName.message}</p>
                  ) : null}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-tz"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      IANA Timezone
                    </label>
                    <Input
                      id="settings-tz"
                      aria-invalid={Boolean(errors.timezone)}
                      {...register("timezone")}
                    />
                    {errors.timezone ? (
                      <p className="mt-1 text-xs text-danger">{errors.timezone.message}</p>
                    ) : null}
                  </div>
                  <div>
                    <label
                      htmlFor="settings-week"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Week starts on
                    </label>
                    <Select
                      id="settings-week"
                      {...register("weekStartsOn", { valueAsNumber: true })}
                    >
                      <option value={1}>Monday</option>
                      <option value={0}>Sunday</option>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-start"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Working hours start
                    </label>
                    <Input id="settings-start" type="time" {...register("workHoursStart")} />
                  </div>
                  <div>
                    <label
                      htmlFor="settings-end"
                      className="mb-1 block text-xs font-medium text-ink-secondary"
                    >
                      Working hours end
                    </label>
                    <Input id="settings-end" type="time" {...register("workHoursEnd")} />
                  </div>
                </div>

                {savedMessage ? (
                  <p className="text-xs font-medium text-success">{savedMessage}</p>
                ) : null}

                {updateProfile.error ? (
                  <p role="alert" className="text-xs text-danger">
                    {updateProfile.error.message}
                  </p>
                ) : null}

                <Button type="submit" disabled={updateProfile.isPending}>
                  {updateProfile.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Save Profile
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {/* Appearance & Data */}
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Choose your preferred color theme</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "light", label: "Light", icon: Sun },
                  { id: "dark", label: "Dark", icon: Moon },
                  { id: "system", label: "System", icon: Monitor },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = theme === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTheme(item.id)}
                    className={cn(
                      "flex flex-col items-center gap-1.5 rounded-[8px] border py-3 text-xs font-medium transition-colors",
                      active
                        ? "border-brand bg-brand-subtle text-brand"
                        : "border-line bg-surface text-ink-secondary hover:bg-elevated",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Data Portability & Account</CardTitle>
              <CardDescription>
                Export your personal LifeOS records or delete your account
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                disabled={exportData.isPending}
                onClick={() => void handleExport()}
              >
                {exportData.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Export All Data (JSON)
              </Button>

              <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
                <DialogTrigger asChild>
                  <Button type="button" variant="destructive" className="w-full">
                    <Trash2 className="h-4 w-4" />
                    Delete Account
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Delete LifeOS account</DialogTitle>
                    <DialogDescription>
                      This permanently soft-deletes your workspace and revokes access. Type DELETE
                      below to confirm.
                    </DialogDescription>
                  </DialogHeader>
                  <form onSubmit={handleDeleteAccount} className="space-y-3">
                    <Input
                      aria-label="Confirm DELETE"
                      value={deleteConfirm}
                      onChange={(e) => setDeleteConfirm(e.target.value)}
                      placeholder="Type DELETE"
                    />
                    {deleteError ? (
                      <p role="alert" className="text-xs text-danger">
                        {deleteError}
                      </p>
                    ) : null}
                    <DialogFooter>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setDeleteOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        variant="destructive"
                        disabled={deleteAccount.isPending}
                      >
                        Permanently Delete
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Notification Preferences */}
      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <Bell className="h-4 w-4 text-brand" />
          <div>
            <CardTitle>Notification Preferences</CardTitle>
            <CardDescription>
              Control in-app and mobile push reminders by event type
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {prefsQuery.isLoading ? (
            <CardListSkeleton rows={3} />
          ) : prefsQuery.isError ? (
            <ErrorState
              message={prefsQuery.error.message}
              onRetry={() => void prefsQuery.refetch()}
            />
          ) : (prefsQuery.data ?? []).length === 0 ? (
            <p className="text-xs text-ink-muted">No notification preference records found.</p>
          ) : (
            <div className="divide-y divide-line">
              {(prefsQuery.data ?? []).map((pref) => (
                <div
                  key={pref.type}
                  className="flex flex-wrap items-center justify-between gap-4 py-3"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">{pref.type.replaceAll("_", " ")}</Badge>
                    <span className="text-xs text-ink-muted tabular-nums">
                      Lead: {pref.leadTimeMinutes}m
                    </span>
                  </div>

                  <div className="flex items-center gap-4 text-xs">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={pref.inAppEnabled}
                        onChange={(e) =>
                          void handleTogglePref(pref.type, { inAppEnabled: e.target.checked })
                        }
                        aria-label={`${pref.type} in-app`}
                        className="accent-brand"
                      />
                      In-App
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={pref.pushEnabled}
                        onChange={(e) =>
                          void handleTogglePref(pref.type, { pushEnabled: e.target.checked })
                        }
                        aria-label={`${pref.type} push`}
                        className="accent-brand"
                      />
                      Push
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
