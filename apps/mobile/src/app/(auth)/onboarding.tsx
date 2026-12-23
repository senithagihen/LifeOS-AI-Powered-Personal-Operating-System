import { Ionicons } from "@expo/vector-icons";
import { CompleteOnboardingSchema } from "@lifeos/shared";
import { useRouter } from "expo-router";
import * as React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { ErrorState, ScreenContainer, SegmentedTabs } from "@/components/ui/screen";
import { MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import { useMobileApiClient } from "@/hooks/use-api-client";
import { useCompleteOnboarding, useUserProfile } from "@/hooks/use-user-profile";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { triggerSuccessHaptic } from "@/services/haptics";
import { registerExpoPushDevice } from "@/services/push-notifications";

const FOCUS_OPTIONS = ["Work", "Learning", "Health", "Finance", "Personal", "Creative"] as const;

export default function OnboardingScreen() {
  const router = useRouter();
  const { tokens, reducedMotion } = useLifeOsTheme();
  const { api } = useMobileApiClient();
  const profileQuery = useUserProfile();
  const completeOnboarding = useCompleteOnboarding();

  const detectedTz = React.useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, []);

  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1);
  const [displayName, setDisplayName] = React.useState("");
  const [timezone, setTimezone] = React.useState(detectedTz);
  const [workHoursStart, setWorkHoursStart] = React.useState("09:00");
  const [workHoursEnd, setWorkHoursEnd] = React.useState("17:30");
  const [weekStartsOn, setWeekStartsOn] = React.useState<"1" | "0">("1");
  const [focusAreas, setFocusAreas] = React.useState<string[]>(["Work", "Health"]);
  const [pushStatusText, setPushStatusText] = React.useState<string | null>(null);
  const [validationError, setValidationError] = React.useState<string | null>(null);

  const syncedRef = React.useRef(false);

  React.useEffect(() => {
    const profile = profileQuery.data;
    if (!profile) return;
    if (profile.onboardingCompleted) {
      router.replace("/(tabs)");
      return;
    }
    if (!syncedRef.current) {
      syncedRef.current = true;
      if (profile.displayName) setDisplayName(profile.displayName);
      if (profile.timezone && profile.timezone !== "UTC") setTimezone(profile.timezone);
    }
  }, [profileQuery.data, router]);

  const toggleFocus = (area: string) => {
    setFocusAreas((prev) =>
      prev.includes(area) ? prev.filter((item) => item !== area) : [...prev, area],
    );
  };

  const handleNextStep = () => {
    setValidationError(null);
    if (step === 1) {
      const check = CompleteOnboardingSchema.pick({ displayName: true, timezone: true }).safeParse({
        displayName,
        timezone,
      });
      if (!check.success) {
        setValidationError(check.error.issues[0]?.message ?? "Check display name and timezone.");
        return;
      }
      setStep(2);
    } else if (step === 2) {
      const check = CompleteOnboardingSchema.pick({
        workHoursStart: true,
        workHoursEnd: true,
      }).safeParse({ workHoursStart, workHoursEnd });
      if (!check.success) {
        setValidationError("Use HH:MM format (e.g. 09:00 and 17:30).");
        return;
      }
      setStep(3);
    } else if (step === 3) {
      setStep(4);
    }
  };

  const handleEnableNotifications = async () => {
    setPushStatusText(null);
    try {
      const res = await registerExpoPushDevice(api);
      setPushStatusText(
        res.granted
          ? "Reminders enabled for your device."
          : "Permission declined — you can enable notifications later in Settings.",
      );
    } catch {
      setPushStatusText("Push registration skipped while offline.");
    }
  };

  const handleFinish = async () => {
    setValidationError(null);
    const parsed = CompleteOnboardingSchema.safeParse({
      displayName,
      timezone,
      weekStartsOn: Number(weekStartsOn),
      workHoursStart,
      workHoursEnd,
      focusAreas,
    });

    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? "Check onboarding values.");
      return;
    }

    await completeOnboarding.mutateAsync(parsed.data);
    await triggerSuccessHaptic(reducedMotion);
    router.replace("/(tabs)");
  };

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.progressRow}>
        {[1, 2, 3, 4].map((idx) => (
          <View
            key={idx}
            style={[
              styles.progressBar,
              {
                backgroundColor: idx <= step ? tokens.accent.primary : tokens.bg.elevated,
              },
            ]}
          />
        ))}
      </View>

      <View style={styles.header}>
        <AppText variant="caption" color="brand">
          STEP {step} OF 4
        </AppText>
        <AppText variant="display">Set up LifeOS</AppText>
        <AppText variant="body" color="secondary">
          Configure your timezone, daily schedule, focus areas, and reminder permissions.
        </AppText>
      </View>

      {profileQuery.isError ? (
        <ErrorState
          message={profileQuery.error.message}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : null}

      <AppCard style={styles.card}>
        {step === 1 ? (
          <>
            <AppInput
              label="Display name"
              placeholder="Alex Rivera"
              value={displayName}
              onChangeText={setDisplayName}
            />
            <AppInput
              label="IANA Timezone"
              placeholder="America/New_York"
              autoCapitalize="none"
              value={timezone}
              onChangeText={setTimezone}
            />
          </>
        ) : null}

        {step === 2 ? (
          <>
            <View style={styles.row}>
              <View style={styles.flexItem}>
                <AppInput
                  label="Work start (HH:MM)"
                  placeholder="09:00"
                  value={workHoursStart}
                  onChangeText={setWorkHoursStart}
                />
              </View>
              <View style={styles.flexItem}>
                <AppInput
                  label="Work end (HH:MM)"
                  placeholder="17:30"
                  value={workHoursEnd}
                  onChangeText={setWorkHoursEnd}
                />
              </View>
            </View>
            <AppText variant="caption" color="secondary">
              Week starts on
            </AppText>
            <SegmentedTabs
              value={weekStartsOn}
              onChange={setWeekStartsOn}
              options={[
                { value: "1", label: "Monday" },
                { value: "0", label: "Sunday" },
              ]}
            />
          </>
        ) : null}

        {step === 3 ? (
          <>
            <AppText variant="h3">Choose your focus areas</AppText>
            <View style={styles.chipsWrap}>
              {FOCUS_OPTIONS.map((area) => {
                const selected = focusAreas.includes(area);
                return (
                  <Pressable
                    key={area}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => toggleFocus(area)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: selected
                          ? tokens.accent.primarySubtle
                          : tokens.bg.elevated,
                        borderColor: selected ? tokens.accent.primary : tokens.border.subtle,
                      },
                    ]}
                  >
                    {selected ? (
                      <Ionicons name="checkmark" size={14} color={tokens.accent.primary} />
                    ) : null}
                    <AppText variant="caption" color={selected ? "brand" : "secondary"}>
                      {area}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {step === 4 ? (
          <View style={styles.primingBox}>
            <View style={[styles.bellCircle, { backgroundColor: tokens.accent.primarySubtle }]}>
              <Ionicons name="notifications-outline" size={26} color={tokens.accent.primary} />
            </View>
            <AppText variant="h3">Stay on top of Today</AppText>
            <AppText variant="body" color="secondary">
              Enable reminders for upcoming calendar blocks, due tasks, and daily habit nudges.
              Respects quiet hours configured in Settings.
            </AppText>
            <AppButton
              label="Allow Reminders"
              variant="secondary"
              onPress={() => void handleEnableNotifications()}
            />
            {pushStatusText ? (
              <AppText variant="caption" color="brand">
                {pushStatusText}
              </AppText>
            ) : null}
          </View>
        ) : null}

        {validationError || completeOnboarding.error ? (
          <AppText variant="caption" color="danger" accessibilityRole="alert">
            {validationError ?? completeOnboarding.error?.message}
          </AppText>
        ) : null}

        <View style={styles.actions}>
          {step > 1 ? (
            <AppButton
              label="Back"
              variant="secondary"
              onPress={() => setStep((s) => (s === 4 ? 3 : s === 3 ? 2 : 1))}
              style={styles.flexItem}
            />
          ) : null}
          {step < 4 ? (
            <AppButton
              label="Continue"
              variant="primary"
              onPress={handleNextStep}
              style={styles.flexItem}
            />
          ) : (
            <AppButton
              label="Enter LifeOS"
              variant="primary"
              loading={completeOnboarding.isPending}
              onPress={() => void handleFinish()}
              style={styles.flexItem}
            />
          )}
        </View>
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  progressRow: {
    flexDirection: "row",
    gap: Spacing.xs,
    paddingTop: Spacing.sm,
  },
  progressBar: {
    flex: 1,
    height: 4,
    borderRadius: Radii.full,
  },
  header: {
    gap: Spacing.xs,
  },
  card: {
    gap: Spacing.md,
  },
  row: {
    flexDirection: "row",
    gap: Spacing.md,
  },
  flexItem: {
    flex: 1,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    minHeight: MinTouchTarget - 6,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.full,
    borderWidth: 1,
  },
  primingBox: {
    gap: Spacing.md,
    alignItems: "flex-start",
  },
  bellCircle: {
    width: 48,
    height: 48,
    borderRadius: Radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
});
