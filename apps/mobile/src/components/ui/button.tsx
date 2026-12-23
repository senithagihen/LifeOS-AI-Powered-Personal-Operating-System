import * as React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  type PressableProps,
  type ViewStyle,
} from "react-native";
import { MinTouchTarget, Radii, Spacing } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { AppText } from "./app-text";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "ai";
export type ButtonSize = "sm" | "md" | "lg";

interface AppButtonProps extends Omit<PressableProps, "style"> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
  style?: ViewStyle;
}

export function AppButton({
  label,
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  icon,
  style,
  accessibilityLabel,
  ...props
}: AppButtonProps) {
  const { tokens } = useLifeOsTheme();
  const isDisabled = disabled || loading;

  const containerColors: Record<
    ButtonVariant,
    { bg: string; border?: string; text: "inverse" | "primary" | "brand" | "ai" }
  > = {
    primary: { bg: tokens.accent.primary, text: "inverse" },
    secondary: { bg: tokens.bg.surface, border: tokens.border.subtle, text: "primary" },
    ghost: { bg: "transparent", text: "secondary" as "primary" },
    destructive: { bg: tokens.status.danger, text: "inverse" },
    ai: { bg: tokens.ai.accent, text: "inverse" },
  };

  const palette = containerColors[variant];
  const minHeight = size === "lg" ? 48 : MinTouchTarget;
  const paddingHorizontal = size === "sm" ? Spacing.md : Spacing.lg;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight,
          paddingHorizontal,
          backgroundColor: palette.bg,
          borderColor: palette.border ?? "transparent",
          borderWidth: palette.border ? 1 : 0,
          opacity: isDisabled ? 0.5 : pressed ? 0.84 : 1,
        },
        style,
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={palette.text === "inverse" ? tokens.text.inverse : tokens.accent.primary}
        />
      ) : (
        icon
      )}
      <AppText
        variant={size === "sm" ? "caption" : "bodyMedium"}
        color={variant === "ghost" ? "secondary" : palette.text}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    borderRadius: Radii.sm,
  },
});
