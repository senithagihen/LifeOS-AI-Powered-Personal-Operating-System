import { useAuth } from "@clerk/clerk-expo";
import { DeleteAccountSchema, UpdateUserProfileSchema } from "@lifeos/shared";
import { useRouter } from "expo-router";
import * as React from "react";
import { Alert, Share, StyleSheet, Switch, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { ErrorState, LoadingState, ScreenContainer, SegmentedTabs } from "@/components/ui/screen";
import { Spacing } from "@/constants/theme";
import { useMobileApiClient } from "@/hooks/use-api-client";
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
import { useLifeOsTheme, type ThemePreference } from "@/providers/theme-provider";
import { registerExpoPushDevice } from "@/services/push-notifications";

export default function SettingsScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { api } = useMobileApiClient();
  const { tokens, themePreference, setThemePreference } = useLifeOsTheme();

  const profileQuery = useUserProfile();
  const updateProfile = useUpdateUserProfile();
  const exportData = useExportUserData();
  const deleteAccount = useDeleteUserAccount();
  const prefsQuery = useNotificationPreferences();
  const updatePref = useUpdateNotificationPreference();

  const [displayName, setDisplayName] = React.useState("");
  const [timezone, setTimezone] = React.useState("UTC");
  const [workStart, setWorkStart] = React.useState("09:00");
  const [workEnd, setWorkEnd] = React.useState("17:30");
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [profileSaved, setProfileSaved] = React.useState(false);

  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [pushMessage, setPushMessage] = React.useState<string | null>(null);

  const syncedKeyRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const profile = profileQuery.data;
    if (!profile) return;
    const key = `${profile.id}:${profile.updatedAt}`;
    if (syncedKeyRef.current === key) return;
    syncedKeyRef.current = key;
    setDisplayName(profile.displayName);
    setTimezone(profile.timezone);
    setWorkStart(profile.workHoursStart);
    setWorkEnd(profile.workHoursEnd);
  }, [profileQuery.data]);

  const handleSaveProfile = async () => {
    setProfileError(null);
    setProfileSaved(false);
    const parsed = UpdateUserProfileSchema.safeParse({
      displayName,
      timezone,
      workHoursStart: workStart,
      workHoursEnd: workEnd,
    });
    if (!parsed.success) {
      setProfileError(parsed.error.issues[0]?.message ?? "Check profile settings.");
      return;
    }
    await updateProfile.mutateAsync(parsed.data);
    setProfileSaved(true);
  };

  const handleExport = async () => {
    const data = await exportData.mutateAsync();
    await Share.share({
      title: "LifeOS Data Export",
      message: JSON.stringify(data, null, 2),
    });
  };

  const handleEnableDevicePush = async () => {
    setPushMessage(null);
    try {
      const res = await registerExpoPushDevice(api);
      setPushMessage(
        res.registered
          ? "Device registered for Expo push notifications."
          : res.granted
            ? "Permission granted (physical device required for push token)."
            : "Push notification permission denied.",
      );
    } catch {
      setPushMessage("Failed to register push device. Check your connection.");
    }
  };

  const handleDeleteAccount = () => {
    setDeleteError(null);
    const parsed = DeleteAccountSchema.safeParse({ confirmText: deleteConfirm });
    if (!parsed.success) {
      setDeleteError('Type "DELETE" in uppercase to confirm.');
      return;
    }
    Alert.alert("Delete Account", "This permanently removes your LifeOS workspace.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete Permanently",
        style: "destructive",
        onPress: async () => {
          await deleteAccount.mutateAsync("DELETE");
          await signOut();
          router.replace("/(auth)/sign-in");
        },
      },
    ]);
  };

  return (
    <ScreenContainer keyboardAvoiding>
      {/* Profile & Schedule */}
      <AppCard style={styles.card}>
        <AppText variant="h2">Profile & Working Hours</AppText>
        {profileQuery.isLoading ? (
          <LoadingState label="Loading profile..." />
        ) : profileQuery.isError ? (
          <ErrorState
            message={profileQuery.error.message}
            onRetry={() => void profileQuery.refetch()}
          />
        ) : (
          <>
            <AppInput label="Display name" value={displayName} onChangeText={setDisplayName} />
            <AppInput
              label="IANA Timezone"
              value={timezone}
              onChangeText={setTimezone}
              autoCapitalize="none"
            />
            <View style={styles.rowGap}>
              <View style={styles.flexItem}>
                <AppInput label="Work start" value={workStart} onChangeText={setWorkStart} />
              </View>
              <View style={styles.flexItem}>
                <AppInput label="Work end" value={workEnd} onChangeText={setWorkEnd} />
              </View>
            </View>
            {profileError ? (
              <AppText variant="caption" color="danger">
                {profileError}
              </AppText>
            ) : null}
            {profileSaved ? (
              <AppText variant="caption" color="success">
                Profile settings saved.
              </AppText>
            ) : null}
            <AppButton
              label="Save Profile"
              loading={updateProfile.isPending}
              onPress={() => void handleSaveProfile()}
            />
          </>
        )}
      </AppCard>

      {/* Theme */}
      <AppCard style={styles.card}>
        <AppText variant="h2">Appearance</AppText>
        <SegmentedTabs<ThemePreference>
          value={themePreference}
          onChange={setThemePreference}
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
      </AppCard>

      {/* Notifications */}
      <AppCard style={styles.card}>
        <AppText variant="h2">Notifications & Push</AppText>
        <AppButton
          label="Register Device for Push"
          variant="secondary"
          onPress={() => void handleEnableDevicePush()}
        />
        {pushMessage ? (
          <AppText variant="caption" color="brand">
            {pushMessage}
          </AppText>
        ) : null}
        {prefsQuery.isLoading ? (
          <LoadingState label="Loading preferences..." />
        ) : prefsQuery.isError ? (
          <ErrorState
            message={prefsQuery.error.message}
            onRetry={() => void prefsQuery.refetch()}
          />
        ) : (
          (prefsQuery.data ?? []).map((pref) => (
            <View key={pref.type} style={styles.prefRow}>
              <View style={styles.flexItem}>
                <AppText variant="bodyMedium">{pref.type.replaceAll("_", " ")}</AppText>
                <AppText variant="caption" color="muted" tabularNums>
                  Lead {pref.leadTimeMinutes}m
                </AppText>
              </View>
              <View style={styles.switchGroup}>
                <AppText variant="caption" color="secondary">
                  Push
                </AppText>
                <Switch
                  value={pref.pushEnabled}
                  trackColor={{ true: tokens.accent.primary, false: tokens.border.strong }}
                  onValueChange={(next) =>
                    void updatePref.mutateAsync({
                      type: pref.type,
                      input: { pushEnabled: next },
                    })
                  }
                />
              </View>
            </View>
          ))
        )}
      </AppCard>

      {/* Data & Session */}
      <AppCard style={styles.card}>
        <AppText variant="h2">Data & Account</AppText>
        <AppButton
          label="Export My Data (JSON)"
          variant="secondary"
          loading={exportData.isPending}
          onPress={() => void handleExport()}
        />
        <AppButton
          label="Sign Out"
          variant="secondary"
          onPress={async () => {
            await signOut();
            router.replace("/(auth)/sign-in");
          }}
        />
      </AppCard>

      {/* Danger Zone */}
      <AppCard style={{ borderColor: tokens.status.danger, gap: Spacing.md }}>
        <AppText variant="h3" color="danger">
          Danger Zone
        </AppText>
        <AppInput
          label='Type "DELETE" to permanently delete account'
          placeholder="DELETE"
          autoCapitalize="characters"
          value={deleteConfirm}
          onChangeText={setDeleteConfirm}
          error={deleteError}
        />
        <AppButton
          label="Delete Account Permanently"
          variant="destructive"
          loading={deleteAccount.isPending}
          onPress={handleDeleteAccount}
        />
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.md,
  },
  rowGap: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  flexItem: {
    flex: 1,
  },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: Spacing.xs,
  },
  switchGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
});
