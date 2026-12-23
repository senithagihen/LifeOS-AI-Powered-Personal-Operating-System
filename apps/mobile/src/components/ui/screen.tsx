import { Ionicons } from "@expo/vector-icons";
import * as React from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { MaxContentWidth, MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { AppText } from "./app-text";
import { AppButton } from "./button";
import { AppCard } from "./card";

interface ScreenContainerProps {
  children: React.ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  edges?: Edge[];
  keyboardAvoiding?: boolean;
  footer?: React.ReactNode;
}

export function ScreenContainer({
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
  edges = ["top", "left", "right"],
  keyboardAvoiding = false,
  footer,
}: ScreenContainerProps) {
  const { tokens } = useLifeOsTheme();

  const body = scroll ? (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={tokens.accent.primary}
          />
        ) : undefined
      }
    >
      <View style={styles.inner}>{children}</View>
    </ScrollView>
  ) : (
    <View style={[styles.flex, styles.staticContent]}>
      <View style={[styles.flex, styles.inner]}>{children}</View>
    </View>
  );

  const content = keyboardAvoiding ? (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
    >
      {body}
      {footer}
    </KeyboardAvoidingView>
  ) : (
    <View style={styles.flex}>
      {body}
      {footer}
    </View>
  );

  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: tokens.bg.canvas }]}>
      {content}
    </SafeAreaView>
  );
}

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  const { tokens } = useLifeOsTheme();
  return (
    <View style={styles.centerState} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size="small" color={tokens.accent.primary} />
      <AppText variant="caption" color="secondary">
        {label}
      </AppText>
    </View>
  );
}

export function EmptyState({
  icon = "sparkles-outline",
  title,
  description,
  action,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  const { tokens } = useLifeOsTheme();
  return (
    <AppCard style={styles.stateCard}>
      <View style={[styles.iconCircle, { backgroundColor: tokens.bg.elevated }]}>
        <Ionicons name={icon} size={22} color={tokens.text.secondary} />
      </View>
      <AppText variant="h3" style={styles.centerText}>
        {title}
      </AppText>
      <AppText variant="body" color="secondary" style={styles.centerText}>
        {description}
      </AppText>
      {action ? <View style={styles.stateAction}>{action}</View> : null}
    </AppCard>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { tokens } = useLifeOsTheme();
  return (
    <AppCard
      style={{
        borderColor: tokens.status.danger,
        backgroundColor: tokens.status.dangerSubtle,
        gap: Spacing.sm,
      }}
      accessibilityRole="alert"
    >
      <View style={styles.errorHeader}>
        <Ionicons name="alert-circle-outline" size={18} color={tokens.status.danger} />
        <AppText variant="bodyMedium" color="danger">
          Unable to load data
        </AppText>
      </View>
      <AppText variant="caption" color="secondary">
        {message}
      </AppText>
      {onRetry ? <AppButton label="Retry" variant="secondary" size="sm" onPress={onRetry} /> : null}
    </AppCard>
  );
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  const { tokens } = useLifeOsTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.segmentedWrap,
        { backgroundColor: tokens.bg.elevated, borderColor: tokens.border.subtle },
      ]}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            style={[styles.segmentedItem, active && { backgroundColor: tokens.bg.surface }]}
          >
            <AppText variant="caption" color={active ? "primary" : "secondary"}>
              {opt.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xxxl * 2,
    alignItems: "center",
  },
  staticContent: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    alignItems: "center",
  },
  inner: {
    width: "100%",
    maxWidth: MaxContentWidth,
    gap: Spacing.lg,
  },
  centerState: {
    paddingVertical: Spacing.xxxl,
    alignItems: "center",
    gap: Spacing.sm,
  },
  stateCard: {
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.xxl,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radii.full,
    alignItems: "center",
    justifyContent: "center",
  },
  centerText: {
    textAlign: "center",
  },
  stateAction: {
    marginTop: Spacing.sm,
  },
  errorHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  segmentedWrap: {
    flexDirection: "row",
    borderRadius: Radii.md,
    borderWidth: 1,
    padding: 3,
    gap: 4,
  },
  segmentedItem: {
    flex: 1,
    minHeight: MinTouchTarget - 8,
    borderRadius: Radii.sm,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.sm,
  },
});
