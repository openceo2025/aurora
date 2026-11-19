import { defineConfig } from "@playwright/test";
import uiConfig from "../ui/playwright.config.ts";
export default defineConfig({
  ...uiConfig,
  testDir: ".",
  testMatch: "office.spec.ts",
  outputDir: ".results",
  use: { ...uiConfig.use, reducedMotion: "no-preference" },
});
