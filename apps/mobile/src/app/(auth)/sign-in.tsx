import { isClerkAPIResponseError, useSignIn, useSSO } from "@clerk/clerk-expo";
import { Ionicons } from "@expo/vector-icons";
import * as AuthSession from "expo-auth-session";
import { Link, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import * as React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { ScreenContainer } from "@/components/ui/screen";
import { Radii, Spacing } from "@/constants/theme";
import { useLifeOsTheme } from "@/providers/theme-provider";

WebBrowser.maybeCompleteAuthSession();

const HIGHLIGHTS = [
  {
    title: "Daily Execution",
    description: "Unify Tasks, Projects, and Calendar time blocks with zero friction.",
    icon: "checkmark-circle-outline" as const,
  },
  {
    title: "Goals & Habits",
    description: "Track daily streaks, timezone-safe routines, and quarterly progress.",
    icon: "flame-outline" as const,
  },
  {
    title: "Governed AI Assistant",
    description: "Plan across domains with explicit human approval before changes apply.",
    icon: "sparkles-outline" as const,
  },
];

export default function SignInScreen() {
  const router = useRouter();
  const { signIn, setActive, isLoaded } = useSignIn();
  const { startSSOFlow } = useSSO();
  const { tokens } = useLifeOsTheme();

  const [highlightIndex, setHighlightIndex] = React.useState(0);
  const [emailAddress, setEmailAddress] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSignIn = async () => {
    if (!isLoaded || !signIn) return;
    if (!emailAddress.trim() || !password) {
      setErrorMessage("Enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const attempt = await signIn.create({
        identifier: emailAddress.trim(),
        password,
      });

      if (attempt.status === "complete" && attempt.createdSessionId) {
        await setActive({ session: attempt.createdSessionId });
        router.replace("/(tabs)");
      } else {
        setErrorMessage("Additional verification is required to complete sign-in.");
      }
    } catch (error) {
      if (isClerkAPIResponseError(error)) {
        setErrorMessage(
          error.errors[0]?.longMessage ?? error.errors[0]?.message ?? "Sign-in failed.",
        );
      } else {
        setErrorMessage("Unable to sign in. Check your network connection and try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const { createdSessionId, setActive: setSsoActive } = await startSSOFlow({
        strategy: "oauth_google",
        redirectUrl: AuthSession.makeRedirectUri({ scheme: "lifeos", path: "sso-callback" }),
      });

      if (createdSessionId && setSsoActive) {
        await setSsoActive({ session: createdSessionId });
        router.replace("/(tabs)");
      }
    } catch {
      setErrorMessage("Google sign-in could not be completed.");
    } finally {
      setSubmitting(false);
    }
  };

  const activeHighlight = HIGHLIGHTS[highlightIndex] ?? HIGHLIGHTS[0];

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.hero}>
        <View style={[styles.logoBox, { backgroundColor: tokens.accent.primary }]}>
          <Ionicons name="planet-outline" size={24} color={tokens.text.inverse} />
        </View>
        <AppText variant="display">Welcome to LifeOS</AppText>
        <AppText variant="body" color="secondary">
          Your calm personal operating system for daily focus and long-term direction.
        </AppText>
      </View>

      {activeHighlight ? (
        <AppCard variant="elevated" style={styles.carouselCard}>
          <View style={styles.carouselRow}>
            <Ionicons name={activeHighlight.icon} size={22} color={tokens.accent.primary} />
            <View style={styles.carouselText}>
              <AppText variant="h3">{activeHighlight.title}</AppText>
              <AppText variant="caption" color="secondary">
                {activeHighlight.description}
              </AppText>
            </View>
          </View>
          <View style={styles.dots}>
            {HIGHLIGHTS.map((item, idx) => (
              <Pressable
                key={item.title}
                accessibilityRole="button"
                accessibilityLabel={`Highlight ${idx + 1}: ${item.title}`}
                onPress={() => setHighlightIndex(idx)}
                style={[
                  styles.dot,
                  {
                    backgroundColor:
                      idx === highlightIndex ? tokens.accent.primary : tokens.border.strong,
                  },
                ]}
              />
            ))}
          </View>
        </AppCard>
      ) : null}

      <AppCard style={styles.formCard}>
        <AppInput
          label="Email address"
          placeholder="alex@example.com"
          autoCapitalize="none"
          keyboardType="email-address"
          textContentType="emailAddress"
          value={emailAddress}
          onChangeText={setEmailAddress}
        />

        <AppInput
          label="Password"
          placeholder="Enter your password"
          secureTextEntry
          textContentType="password"
          value={password}
          onChangeText={setPassword}
        />

        {errorMessage ? (
          <AppText variant="caption" color="danger" accessibilityRole="alert">
            {errorMessage}
          </AppText>
        ) : null}

        <AppButton
          label="Sign In"
          variant="primary"
          size="lg"
          loading={submitting}
          onPress={() => void handleSignIn()}
        />

        <AppButton
          label="Continue with Google"
          variant="secondary"
          size="lg"
          disabled={submitting}
          onPress={() => void handleGoogleSignIn()}
          icon={<Ionicons name="logo-google" size={18} color={tokens.text.primary} />}
        />
      </AppCard>

      <View style={styles.footerLink}>
        <AppText variant="body" color="secondary">
          New to LifeOS?{" "}
        </AppText>
        <Link href="/(auth)/sign-up" asChild>
          <Pressable accessibilityRole="link">
            <AppText variant="bodyMedium" color="brand">
              Create account
            </AppText>
          </Pressable>
        </Link>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: Spacing.sm,
    paddingTop: Spacing.lg,
  },
  logoBox: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.xs,
  },
  carouselCard: {
    gap: Spacing.md,
  },
  carouselRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.md,
  },
  carouselText: {
    flex: 1,
    gap: Spacing.xs,
  },
  dots: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  dot: {
    width: 24,
    height: 6,
    borderRadius: Radii.full,
  },
  formCard: {
    gap: Spacing.md,
  },
  footerLink: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: Spacing.sm,
  },
});
