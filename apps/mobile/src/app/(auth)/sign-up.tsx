import { isClerkAPIResponseError, useSignUp } from "@clerk/clerk-expo";
import { Link, useRouter } from "expo-router";
import * as React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui/app-text";
import { AppButton } from "@/components/ui/button";
import { AppCard } from "@/components/ui/card";
import { AppInput } from "@/components/ui/input";
import { ScreenContainer } from "@/components/ui/screen";
import { Spacing } from "@/constants/theme";

export default function SignUpScreen() {
  const router = useRouter();
  const { signUp, setActive, isLoaded } = useSignUp();

  const [emailAddress, setEmailAddress] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [pendingVerification, setPendingVerification] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleStartSignUp = async () => {
    if (!isLoaded || !signUp) return;
    if (!emailAddress.trim() || password.length < 8) {
      setErrorMessage("Enter a valid email and a password of at least 8 characters.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      await signUp.create({
        emailAddress: emailAddress.trim(),
        password,
      });
      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      setPendingVerification(true);
    } catch (error) {
      if (isClerkAPIResponseError(error)) {
        setErrorMessage(
          error.errors[0]?.longMessage ?? error.errors[0]?.message ?? "Sign-up failed.",
        );
      } else {
        setErrorMessage("Unable to create account. Check your connection and retry.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!isLoaded || !signUp) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code: code.trim() });
      if (result.status === "complete" && result.createdSessionId) {
        await setActive({ session: result.createdSessionId });
        router.replace("/(auth)/onboarding");
      } else {
        setErrorMessage("Verification incomplete. Check the code and try again.");
      }
    } catch (error) {
      if (isClerkAPIResponseError(error)) {
        setErrorMessage(
          error.errors[0]?.longMessage ?? error.errors[0]?.message ?? "Invalid code.",
        );
      } else {
        setErrorMessage("Unable to verify email code. Check your connection and retry.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScreenContainer keyboardAvoiding>
      <View style={styles.header}>
        <AppText variant="display">
          {pendingVerification ? "Verify your email" : "Create your LifeOS account"}
        </AppText>
        <AppText variant="body" color="secondary">
          {pendingVerification
            ? `Enter the 6-digit verification code sent to ${emailAddress}.`
            : "Start managing your daily execution, habits, and knowledge securely."}
        </AppText>
      </View>

      <AppCard style={styles.card}>
        {!pendingVerification ? (
          <>
            <AppInput
              label="Email address"
              placeholder="alex@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
              value={emailAddress}
              onChangeText={setEmailAddress}
            />
            <AppInput
              label="Password"
              placeholder="At least 8 characters"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            {errorMessage ? (
              <AppText variant="caption" color="danger" accessibilityRole="alert">
                {errorMessage}
              </AppText>
            ) : null}
            <AppButton
              label="Continue"
              variant="primary"
              size="lg"
              loading={submitting}
              onPress={() => void handleStartSignUp()}
            />
          </>
        ) : (
          <>
            <AppInput
              label="Verification code"
              placeholder="123456"
              keyboardType="number-pad"
              value={code}
              onChangeText={setCode}
            />
            {errorMessage ? (
              <AppText variant="caption" color="danger" accessibilityRole="alert">
                {errorMessage}
              </AppText>
            ) : null}
            <AppButton
              label="Verify & Continue"
              variant="primary"
              size="lg"
              loading={submitting}
              onPress={() => void handleVerifyCode()}
            />
          </>
        )}
      </AppCard>

      <View style={styles.footerLink}>
        <AppText variant="body" color="secondary">
          Already have an account?{" "}
        </AppText>
        <Link href="/(auth)/sign-in" asChild>
          <Pressable accessibilityRole="link">
            <AppText variant="bodyMedium" color="brand">
              Sign in
            </AppText>
          </Pressable>
        </Link>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: Spacing.sm,
    paddingTop: Spacing.lg,
  },
  card: {
    gap: Spacing.md,
  },
  footerLink: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
});
