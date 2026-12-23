import { ClerkLoaded, ClerkProvider, useAuth } from "@clerk/clerk-expo";
import { tokenCache } from "@clerk/clerk-expo/token-cache";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as React from "react";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AppText } from "@/components/ui/app-text";
import { AppCard } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/screen";
import { Spacing } from "@/constants/theme";
import { useUserProfile } from "@/hooks/use-user-profile";
import { LifeOsThemeProvider, useLifeOsTheme } from "@/providers/theme-provider";

void SplashScreen.preventAutoHideAsync();

function RootNavigator() {
  const { isLoaded, isSignedIn } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const { tokens, colorScheme } = useLifeOsTheme();
  const profileQuery = useUserProfile();

  const segmentList = segments as string[];
  const inAuthGroup = segmentList[0] === "(auth)";
  const currentAuthScreen = inAuthGroup ? segmentList[1] : undefined;

  React.useEffect(() => {
    if (isLoaded) {
      void SplashScreen.hideAsync();
    }
  }, [isLoaded]);

  React.useEffect(() => {
    if (!isLoaded) return;

    if (!isSignedIn) {
      if (!inAuthGroup || currentAuthScreen === "onboarding") {
        router.replace("/(auth)/sign-in");
      }
      return;
    }

    if (profileQuery.isLoading || profileQuery.isError) return;

    const completed = profileQuery.data?.onboardingCompleted ?? true;
    if (!completed && currentAuthScreen !== "onboarding") {
      router.replace("/(auth)/onboarding");
    } else if (completed && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [
    isLoaded,
    isSignedIn,
    inAuthGroup,
    currentAuthScreen,
    profileQuery.isLoading,
    profileQuery.isError,
    profileQuery.data?.onboardingCompleted,
    router,
  ]);

  if (!isLoaded) {
    return (
      <View style={[styles.centered, { backgroundColor: tokens.bg.canvas }]}>
        <LoadingState label="Initializing LifeOS..." />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: tokens.bg.surface },
          headerTintColor: tokens.text.primary,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: tokens.bg.canvas },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="tasks/[taskId]" options={{ title: "Task Details" }} />
        <Stack.Screen name="projects/index" options={{ title: "Projects" }} />
        <Stack.Screen name="projects/[projectId]" options={{ title: "Project" }} />
        <Stack.Screen name="notes/index" options={{ title: "Notes" }} />
        <Stack.Screen name="notes/[noteId]" options={{ title: "Note" }} />
        <Stack.Screen
          name="notifications"
          options={{ title: "Notifications", presentation: "modal" }}
        />
        <Stack.Screen name="settings" options={{ title: "Profile & Settings" }} />
        <Stack.Screen name="analytics" options={{ title: "Productivity Analytics" }} />
      </Stack>
    </>
  );
}

function MissingClerkNotice() {
  const { tokens } = useLifeOsTheme();
  React.useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <View style={[styles.centered, { backgroundColor: tokens.bg.canvas, padding: Spacing.xl }]}>
      <AppCard style={{ maxWidth: 420, gap: Spacing.sm }}>
        <AppText variant="h2">Configuration Required</AppText>
        <AppText variant="body" color="secondary">
          Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY and EXPO_PUBLIC_API_URL in your mobile environment
          before signing in to LifeOS.
        </AppText>
      </AppCard>
    </View>
  );
}

export default function RootLayout() {
  const [queryClient] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
          },
        },
      }),
  );

  const publishableKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

  return (
    <GestureHandlerRootView style={styles.flex}>
      <LifeOsThemeProvider>
        <QueryClientProvider client={queryClient}>
          {publishableKey ? (
            <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
              <ClerkLoaded>
                <RootNavigator />
              </ClerkLoaded>
            </ClerkProvider>
          ) : (
            <MissingClerkNotice />
          )}
        </QueryClientProvider>
      </LifeOsThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
