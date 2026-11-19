import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEV_USER_HEADER } from "../auth/fake.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { createDiskStorage } from "../providers/storage.ts";
import { author, homeId, recipePorts, setupProject } from "./test.fixture.ts";

async function run() {
  const root = process.argv[2];
  if (!root || !process.send) throw new Error("停止試験の起動条件がありません。");
  const db = await createPgliteDb({ dataDir: path.join(root, "db") });
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    const ports = recipePorts();
    const disk = createDiskStorage(path.join(root, "parts"));
    ports.storage = {
      ...disk,
      async put(key, bytes, mime) {
        const value = await disk.put(key, bytes, mime);
        if (mime === "image/png") {
          process.send?.("image-saved");
          await new Promise<void>(() => setInterval(() => {}, 1000));
        }
        return value;
      },
    };
    const { app, projects } = await setupProject(db, () => new Date("2026-11-18T05:00:00.000Z"), { ports });
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/command",
        headers: { [DEV_USER_HEADER]: author },
        payload: {
          commandId: "11111111-0000-4000-8000-000000000001",
          command: { type: "project.start", homeId, recipeId: "illust" },
        },
      });
      if (response.statusCode !== 200) throw new Error("作品を開始できませんでした。");
      for (let step = 0; step < 50; step++) {
        if (!(await projects.workOne())) break;
      }
      throw new Error("試験の途中で止まりませんでした。");
    } finally {
      await app.close();
    }
  } finally {
    await db.close();
  }
}

run().catch((error: unknown) => {
  process.send?.(error instanceof Error ? { error: error.message } : { error: "停止試験の失敗" });
  process.exitCode = 1;
});
