import * as React from "react";
import { Text, type TextProps, type TextStyle } from "react-native";
import { Fonts, Typography } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";

export type AppTextVariant = keyof typeof Typography;
export type AppTextColor =
  "primary" | "secondary" | "muted" | "inverse" | "brand" | "ai" | "success" | "warning" | "danger";

interface AppTextProps extends TextProps {
  variant?: AppTextVariant;
  color?: AppTextColor;
  tabularNums?: boolean;
}

export function AppText({
  variant = "body",
  color = "primary",
  tabularNums = false,
  style,
  children,
  ...props
}: AppTextProps) {
  const { tokens } = useLifeOsTheme();

  const resolvedColor: Record<AppTextColor, string> = {
    primary: tokens.text.primary,
    secondary: tokens.text.secondary,
    muted: tokens.text.muted,
    inverse: tokens.text.inverse,
    brand: tokens.accent.primary,
    ai: tokens.ai.accent,
    success: tokens.status.success,
    warning: tokens.status.warning,
    danger: tokens.status.danger,
  };

  const baseStyle: TextStyle = {
    ...Typography[variant],
    color: resolvedColor[color],
    fontFamily: variant === "mono" ? Fonts?.mono : Fonts?.sans,
    fontVariant: tabularNums ? ["tabular-nums"] : undefined,
  };

  return (
    <Text allowFontScaling style={[baseStyle, style]} {...props}>
      {children}
    </Text>
  );
}
