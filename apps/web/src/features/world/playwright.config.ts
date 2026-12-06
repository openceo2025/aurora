import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: ".",
  testMatch: ["harbour.spec.ts", "opening.spec.ts", "workshop.spec.ts", "interiors.spec.ts", "walk.spec.ts"],
  outputDir: "../../../../../test-results/harbour",
  reporter: "list",
  workers: 2,
  use: { channel: "chrome", locale: "ja-JP", baseURL: "http://127.0.0.1:4375", reducedMotion: "reduce" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1366, height: 850 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
  webServer: {
    command: "corepack pnpm --filter @aurora/web exec vite --host 127.0.0.1 --port 4375 --strictPort",
    url: "http://127.0.0.1:4375",
    reuseExistingServer: true,
    cwd: "../../../../..",
    timeout: 40000,
  },
});
