// サーバーの入口。設定を検査し、データベースを開き、（設定されていれば）移行を行い、待ち受ける。
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";

import { type Config, ConfigError, loadConfig } from "./config.ts";
import { loadMigrations, runMigrations } from "./db/migrate.ts";
import { openDb } from "./db/open.ts";
import type { Db } from "./db/types.ts";
import { loadLocalLive, prepareLocalLive, type LocalLive } from "./projects/local-live.ts";
import { loadStorySettings, prepareStoryRuntime } from "./projects/story-startup.ts";

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

const describe = (error: unknown) => (error instanceof Error ? error.message : "不明なエラー");

async function start(
  config: Config,
  db: Db,
  localStoryRoot?: string,
  story?: Awaited<ReturnType<typeof prepareStoryRuntime>>,
  live?: LocalLive,
): Promise<void> {
  if (config.migrateOnStart) {
    const result = await runMigrations(db, await loadMigrations(MIGRATIONS_DIR));
    if (result.applied.length > 0) console.log(`移行を適用しました：${result.applied.join("、")}`);
  }

  const app = localStoryRoot
    ? await (await import("./projects/local-preview.ts")).buildLocalStory(config, db, localStoryRoot, { live })
    : story
      ? await story(config, db)
      : await buildApp({ config, db });

  let closing = false;
  const shutdown = async (signal: string) => {
    if (closing) return;
    closing = true;
    app.log.info({ signal }, "終了します");
    let code = 0;
    try {
      await app.close();
    } catch (error) {
      console.error(`待ち受けを閉じるのに失敗しました：${describe(error)}`);
      code = 1;
    }
    try {
      await db.close();
    } catch (error) {
      console.error(`データベースを閉じるのに失敗しました：${describe(error)}`);
      code = 1;
    }
    process.exit(code);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ host: config.host, port: config.port });
  console.log(
    `Aurora サーバー：http://${config.host}:${config.port}（${config.env}、認証：${config.authMode}、データベース：${config.database.kind}）`,
  );
  if (localStoryRoot) console.log(live?.notice ?? "社員は模擬です。外部のAIは呼びません。");
}

async function main(): Promise<void> {
  const loaded = loadConfig(process.env);
  const localStory = process.env.AURORA_LOCAL_STORY === "1";
  if (localStory && (loaded.env !== "development" || loaded.authMode !== "fake" || loaded.host !== "127.0.0.1")) {
    throw new Error("物語のローカル試用は開発用の127.0.0.1でだけ使えます。");
  }
  const root = localStory ? fileURLToPath(new URL("../.data/local-story/", import.meta.url)) : undefined;
  const config: Config = root
    ? { ...loaded, migrateOnStart: true, database: { kind: "pglite", dir: join(root, "db") } }
    : loaded;
  const settings = loadStorySettings(process.env, config);
  const story = settings ? await prepareStoryRuntime(settings) : undefined;
  const liveSettings = loadLocalLive(process.env, loaded);
  const live = liveSettings ? await prepareLocalLive(liveSettings) : undefined;
  const db = await openDb(config);
  try {
    await start(config, db, root, story, live);
  } catch (error) {
    // 起動の途中で失敗したら、開いたデータベースを閉じてから終わる（埋め込みのデータベースを、書きかけで残さない）。
    try {
      await db.close();
    } catch {
      // 閉じるのに失敗しても、元のエラーを伝える。
    }
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof ConfigError ? error.message : `起動に失敗しました：${describe(error)}`);
  process.exit(1);
});
