import * as React from "react";
import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { MinTouchTarget, Radii, Spacing, Typography } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";
import { AppText } from "./app-text";

interface AppInputProps extends TextInputProps {
  label?: string;
  error?: string | null;
}

export function AppInput({ label, error, style, multiline, ...props }: AppInputProps) {
  const { tokens } = useLifeOsTheme();
  const [focused, setFocused] = React.useState(false);

  return (
    <View style={styles.wrapper}>
      {label ? (
        <AppText variant="caption" color="secondary">
          {label}
        </AppText>
      ) : null}
      <TextInput
        allowFontScaling
        placeholderTextColor={tokens.text.muted}
        multiline={multiline}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        accessibilityLabel={props.accessibilityLabel ?? label}
        style={[
          styles.input,
          {
            backgroundColor: tokens.bg.surface,
            color: tokens.text.primary,
            borderColor: error
              ? tokens.status.danger
              : focused
                ? tokens.accent.primary
                : tokens.border.subtle,
            minHeight: multiline ? 92 : MinTouchTarget,
            textAlignVertical: multiline ? "top" : "center",
          },
          style,
        ]}
        {...props}
      />
      {error ? (
        <AppText variant="caption" color="danger">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: Spacing.xs,
  },
  input: {
    ...Typography.body,
    borderRadius: Radii.sm,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
});
