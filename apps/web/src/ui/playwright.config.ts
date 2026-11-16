import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: ".results",
  snapshotPathTemplate: "{testDir}/__screenshots__/{arg}{ext}",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:5298",
    channel: "chrome",
    headless: true,
    reducedMotion: "reduce",
    locale: "ja-JP",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "corepack pnpm --dir ../.. dev --host 127.0.0.1 --port 5298",
    url: "http://127.0.0.1:5298/lab/ui",
    reuseExistingServer: false,
    timeout: 30000,
  },
});
