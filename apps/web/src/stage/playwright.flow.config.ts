import { defineConfig } from "@playwright/test";
import stage from "./playwright.config.ts";
export default defineConfig({
  ...stage,
  use: { ...stage.use, reducedMotion: "no-preference" },
  testMatch: "*.flow.spec.ts",
  testIgnore: [],
  outputDir: ".results",
});
