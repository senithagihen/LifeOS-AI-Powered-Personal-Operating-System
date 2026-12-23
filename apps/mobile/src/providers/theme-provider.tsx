import * as SecureStore from "expo-secure-store";
import * as React from "react";
import { AccessibilityInfo, Platform, useColorScheme } from "react-native";
import { DarkThemeTokens, LightThemeTokens, type ThemeTokens } from "@/constants/theme";

export type ThemePreference = "system" | "light" | "dark";

const THEME_PREF_KEY = "lifeos_theme_preference";

interface ThemeContextValue {
  tokens: ThemeTokens;
  colorScheme: "light" | "dark";
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;
  reducedMotion: boolean;
}

const ThemeContext = React.createContext<ThemeContextValue>({
  tokens: LightThemeTokens,
  colorScheme: "light",
  themePreference: "system",
  setThemePreference: () => undefined,
  reducedMotion: false,
});

export function LifeOsThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [themePreference, setThemePrefState] = React.useState<ThemePreference>("system");
  const [reducedMotion, setReducedMotion] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    if (Platform.OS !== "web") {
      void SecureStore.getItemAsync(THEME_PREF_KEY)
        .then((stored) => {
          if (active && (stored === "light" || stored === "dark" || stored === "system")) {
            setThemePrefState(stored);
          }
        })
        .catch(() => undefined);
    }

    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReducedMotion(enabled);
      })
      .catch(() => undefined);

    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      setReducedMotion(enabled);
    });

    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const setThemePreference = React.useCallback((pref: ThemePreference) => {
    setThemePrefState(pref);
    if (Platform.OS !== "web") {
      void SecureStore.setItemAsync(THEME_PREF_KEY, pref).catch(() => undefined);
    }
  }, []);

  const colorScheme: "light" | "dark" =
    themePreference === "system" ? (systemScheme === "dark" ? "dark" : "light") : themePreference;

  const tokens = colorScheme === "dark" ? DarkThemeTokens : LightThemeTokens;

  const value = React.useMemo(
    () => ({
      tokens,
      colorScheme,
      themePreference,
      setThemePreference,
      reducedMotion,
    }),
    [tokens, colorScheme, themePreference, setThemePreference, reducedMotion],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useLifeOsTheme(): ThemeContextValue {
  return React.useContext(ThemeContext);
}
