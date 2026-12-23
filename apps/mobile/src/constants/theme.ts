import { Platform } from "react-native";

export interface ThemeTokens {
  mode: "light" | "dark";
  bg: {
    canvas: string;
    surface: string;
    elevated: string;
    overlay: string;
  };
  text: {
    primary: string;
    secondary: string;
    muted: string;
    inverse: string;
  };
  border: {
    subtle: string;
    strong: string;
  };
  accent: {
    primary: string;
    primarySubtle: string;
  };
  ai: {
    accent: string;
    surface: string;
  };
  status: {
    success: string;
    successSubtle: string;
    warning: string;
    warningSubtle: string;
    danger: string;
    dangerSubtle: string;
    info: string;
    infoSubtle: string;
  };
  categoryTints: Record<
    "FOCUS" | "MEETING" | "HABIT" | "PERSONAL" | "BREAK",
    { border: string; fill: string }
  >;
}

export const LightThemeTokens: ThemeTokens = {
  mode: "light",
  bg: {
    canvas: "#FAFAFA",
    surface: "#FFFFFF",
    elevated: "#F4F5F7",
    overlay: "rgba(15, 23, 42, 0.45)",
  },
  text: {
    primary: "#0F172A",
    secondary: "#475569",
    muted: "#94A3B8",
    inverse: "#FFFFFF",
  },
  border: {
    subtle: "#E2E8F0",
    strong: "#CBD5E1",
  },
  accent: {
    primary: "#4F46E5",
    primarySubtle: "#EEF2FF",
  },
  ai: {
    accent: "#7C3AED",
    surface: "#F5F3FF",
  },
  status: {
    success: "#059669",
    successSubtle: "#ECFDF5",
    warning: "#D97706",
    warningSubtle: "#FFFBEB",
    danger: "#DC2626",
    dangerSubtle: "#FEF2F2",
    info: "#0284C7",
    infoSubtle: "#F0F9FF",
  },
  categoryTints: {
    FOCUS: { border: "#4F46E5", fill: "rgba(79, 70, 229, 0.10)" },
    MEETING: { border: "#0284C7", fill: "rgba(2, 132, 199, 0.10)" },
    HABIT: { border: "#059669", fill: "rgba(5, 150, 105, 0.10)" },
    PERSONAL: { border: "#D97706", fill: "rgba(217, 119, 6, 0.10)" },
    BREAK: { border: "#64748B", fill: "rgba(100, 116, 139, 0.08)" },
  },
};

export const DarkThemeTokens: ThemeTokens = {
  mode: "dark",
  bg: {
    canvas: "#0B0D11",
    surface: "#12151C",
    elevated: "#1A1E27",
    overlay: "rgba(0, 0, 0, 0.65)",
  },
  text: {
    primary: "#F1F5F9",
    secondary: "#94A3B8",
    muted: "#64748B",
    inverse: "#0F172A",
  },
  border: {
    subtle: "#232834",
    strong: "#334155",
  },
  accent: {
    primary: "#6366F1",
    primarySubtle: "rgba(99, 102, 241, 0.14)",
  },
  ai: {
    accent: "#A78BFA",
    surface: "rgba(124, 58, 237, 0.12)",
  },
  status: {
    success: "#34D399",
    successSubtle: "rgba(52, 211, 153, 0.14)",
    warning: "#FBBF24",
    warningSubtle: "rgba(251, 191, 36, 0.14)",
    danger: "#F87171",
    dangerSubtle: "rgba(248, 113, 113, 0.14)",
    info: "#38BDF8",
    infoSubtle: "rgba(56, 189, 248, 0.14)",
  },
  categoryTints: {
    FOCUS: { border: "#6366F1", fill: "rgba(99, 102, 241, 0.14)" },
    MEETING: { border: "#38BDF8", fill: "rgba(56, 189, 248, 0.14)" },
    HABIT: { border: "#34D399", fill: "rgba(52, 211, 153, 0.14)" },
    PERSONAL: { border: "#FBBF24", fill: "rgba(251, 191, 36, 0.14)" },
    BREAK: { border: "#94A3B8", fill: "rgba(148, 163, 184, 0.10)" },
  },
};

export const Typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: "700" as const, letterSpacing: -0.7 },
  h1: { fontSize: 22, lineHeight: 28, fontWeight: "600" as const, letterSpacing: -0.4 },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: "600" as const, letterSpacing: -0.25 },
  h3: { fontSize: 16, lineHeight: 22, fontWeight: "600" as const, letterSpacing: -0.15 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "400" as const },
  bodyMedium: { fontSize: 15, lineHeight: 20, fontWeight: "500" as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: "500" as const },
  mono: { fontSize: 12, lineHeight: 16, fontWeight: "500" as const },
};

export const Fonts = Platform.select({
  ios: { sans: "System", mono: "Menlo" },
  android: { sans: "sans-serif", mono: "monospace" },
  default: { sans: "System", mono: "monospace" },
});

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radii = {
  sm: 6,
  md: 10,
  lg: 14,
  full: 9999,
} as const;

export const MinTouchTarget = 44;
export const MaxContentWidth = 760;

export const Colors = {
  light: {
    text: LightThemeTokens.text.primary,
    background: LightThemeTokens.bg.canvas,
    backgroundElement: LightThemeTokens.bg.elevated,
    backgroundSelected: LightThemeTokens.accent.primarySubtle,
    textSecondary: LightThemeTokens.text.secondary,
  },
  dark: {
    text: DarkThemeTokens.text.primary,
    background: DarkThemeTokens.bg.canvas,
    backgroundElement: DarkThemeTokens.bg.elevated,
    backgroundSelected: DarkThemeTokens.accent.primarySubtle,
    textSecondary: DarkThemeTokens.text.secondary,
  },
} as const;
