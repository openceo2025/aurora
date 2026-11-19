import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";
import { boundaryConfigs } from "./tools/lint/boundaries.mjs";
import uiTokens from "./apps/web/src/ui/token-lint.mjs";

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig(
  {
    name: "aurora/ignores",
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "**/.data/**",
      "assets/**",
      "art-src/**",
      "content/**",
      "docs/**",
      "tasks/**",
      // ほかの票が持つ道具。その票が、自分の lint の決まりを足す。
      "tools/sprites/**",
      "tools/art/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    name: "aurora/common",
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    name: "aurora/node",
    files: ["**/*.{js,mjs,cjs}", "apps/server/**/*.ts", "packages/**/*.ts", "apps/web/*.ts", "apps/web/scripts/**"],
    languageOptions: { globals: globals.node },
  },
  {
    name: "aurora/web",
    files: ["apps/web/src/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
  },
  {
    name: "aurora/web/react-hooks",
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ...reactHooks.configs.flat.recommended,
  },
  ...boundaryConfigs(root),
  {
    name: "aurora/ui-css-tokens",
    files: ["apps/web/src/{ui,stage,diorama,lab}/**/*.css"],
    ignores: ["apps/web/src/ui/tokens/**"],
    plugins: { "ui-tokens": uiTokens },
    processor: "ui-tokens/css",
    rules: { "ui-tokens/css-tokens": "error" },
  },
  {
    name: "aurora/ui-inline-tokens",
    files: ["apps/web/src/{ui,stage,diorama,lab}/**/*.{ts,tsx}"],
    ignores: ["**/*.test.*", "**/tokens/**"],
    plugins: { "ui-tokens": uiTokens },
    rules: { "ui-tokens/inline-tokens": "error" },
  },
);
