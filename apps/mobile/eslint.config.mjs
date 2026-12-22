import { baseConfig } from "@lifeos/config/eslint/base.mjs";

export default [
  ...baseConfig,
  {
    ignores: ["scripts/**", ".expo/**"],
  },
  {
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
];
