import * as React from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import { Radii, Spacing } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";

interface AppCardProps extends ViewProps {
  variant?: "default" | "elevated" | "ai";
  padded?: boolean;
}

export function AppCard({
  variant = "default",
  padded = true,
  style,
  children,
  ...props
}: AppCardProps) {
  const { tokens } = useLifeOsTheme();

  const backgroundColor =
    variant === "ai"
      ? tokens.ai.surface
      : variant === "elevated"
        ? tokens.bg.elevated
        : tokens.bg.surface;

  const borderColor = variant === "ai" ? tokens.ai.accent : tokens.border.subtle;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor,
          borderColor,
          padding: padded ? Spacing.lg : 0,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radii.md,
    borderWidth: 1,
  },
});
