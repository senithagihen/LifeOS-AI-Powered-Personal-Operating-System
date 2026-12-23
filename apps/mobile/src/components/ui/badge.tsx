import * as React from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { Radii, Spacing } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { AppText, type AppTextColor } from "./app-text";

export type BadgeVariant = "neutral" | "brand" | "ai" | "success" | "warning" | "danger" | "info";

interface AppBadgeProps {
  label: string;
  variant?: BadgeVariant;
  style?: ViewStyle;
}

export function AppBadge({ label, variant = "neutral", style }: AppBadgeProps) {
  const { tokens } = useLifeOsTheme();

  const map: Record<BadgeVariant, { bg: string; border: string; text: AppTextColor }> = {
    neutral: { bg: tokens.bg.elevated, border: tokens.border.subtle, text: "secondary" },
    brand: { bg: tokens.accent.primarySubtle, border: tokens.accent.primary, text: "brand" },
    ai: { bg: tokens.ai.surface, border: tokens.ai.accent, text: "ai" },
    success: { bg: tokens.status.successSubtle, border: tokens.status.success, text: "success" },
    warning: { bg: tokens.status.warningSubtle, border: tokens.status.warning, text: "warning" },
    danger: { bg: tokens.status.dangerSubtle, border: tokens.status.danger, text: "danger" },
    info: { bg: tokens.status.infoSubtle, border: tokens.status.info, text: "secondary" },
  };

  const palette = map[variant];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      <AppText variant="caption" color={palette.text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    borderRadius: Radii.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
});
