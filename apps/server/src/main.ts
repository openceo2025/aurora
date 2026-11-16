// サーバーの入口。設定を検査し、データベースを開き、（設定されていれば）移行を行い、待ち受ける。
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";
import { createAuthProvider } from "./auth/index.ts";
import { type Config, ConfigError, loadConfig } from "./config.ts";
import { loadMigrations, runMigrations } from "./db/migrate.ts";
import { openDb } from "./db/open.ts";
import type { Db } from "./db/types.ts";

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

const describe = (error: unknown) => (error instanceof Error ? error.message : "不明なエラー");

async function start(config: Config, db: Db): Promise<void> {
  if (config.migrateOnStart) {
    const result = await runMigrations(db, await loadMigrations(MIGRATIONS_DIR));
    if (result.applied.length > 0) console.log(`移行を適用しました：${result.applied.join("、")}`);
  }

  const app = await buildApp({ config, db, auth: createAuthProvider(config) });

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
}

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const db = await openDb(config);
  try {
    await start(config, db);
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
