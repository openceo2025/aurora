import { defineConfig } from "@playwright/test";
import base from "./playwright.config.ts";
export default defineConfig({
  ...base,
  testMatch: "*.performance.spec.ts",
  testIgnore: [],
  use: { ...base.use, baseURL: "http://127.0.0.1:5299", reducedMotion: "no-preference" },
  webServer: {
    command: "corepack pnpm --dir ../.. preview --host 127.0.0.1 --port 5299",
    url: "http://127.0.0.1:5299/lab/stage",
    reuseExistingServer: false,
  },
});
