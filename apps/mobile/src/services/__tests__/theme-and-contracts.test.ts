import { CompleteOnboardingSchema, DeleteAccountSchema } from "@lifeos/shared";
import { describe, expect, it } from "vitest";
import { DarkThemeTokens, LightThemeTokens } from "@/constants/theme";
import { SendAiPromptSchema } from "@/services/ai-types";

describe("mobile theme tokens and shared schema contracts", () => {
  it("provides matching semantic keys in Light and Dark themes", () => {
    expect(Object.keys(LightThemeTokens)).toEqual(Object.keys(DarkThemeTokens));
    expect(LightThemeTokens.bg.canvas).toBe("#FAFAFA");
    expect(DarkThemeTokens.bg.canvas).toBe("#0B0D11");
  });

  it("validates AI prompts, onboarding, and destructive account deletion", () => {
    expect(SendAiPromptSchema.safeParse({ content: "   " }).success).toBe(false);
    expect(SendAiPromptSchema.safeParse({ content: "Plan my tomorrow" }).success).toBe(true);

    expect(
      CompleteOnboardingSchema.safeParse({
        displayName: "Alex",
        timezone: "America/New_York",
      }).success,
    ).toBe(true);

    expect(DeleteAccountSchema.safeParse({ confirmText: "delete" }).success).toBe(false);
    expect(DeleteAccountSchema.safeParse({ confirmText: "DELETE" }).success).toBe(true);
  });
});
