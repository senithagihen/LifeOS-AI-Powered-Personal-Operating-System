import { Stack } from "expo-router";
import * as React from "react";
import { useLifeOsTheme } from "@/providers/theme-provider";

export default function AuthLayout() {
  const { tokens } = useLifeOsTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: tokens.bg.canvas },
      }}
    >
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="sign-up" />
      <Stack.Screen name="onboarding" />
    </Stack>
  );
}
