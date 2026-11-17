import { defineConfig } from "@playwright/test";
import shared from "../ui/playwright.config.ts";
export default defineConfig({
  ...shared,
  testDir: ".",
  testMatch: "*.spec.ts",
  testIgnore: ["*.flow.spec.ts", "*.performance.spec.ts"],
  outputDir: ".results",
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
});
