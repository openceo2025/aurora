import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // 埋め込みの PostgreSQL（PGlite）の起動に、数秒かかることがある。
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
