// サーバーの入口。設定を検査し、データベースを開き、（設定されていれば）移行を行い、待ち受ける。
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";
import { createAuthProvider } from "./auth/index.ts";
import { ConfigError, loadConfig } from "./config.ts";
import { loadMigrations, runMigrations } from "./db/migrate.ts";
import { openDb } from "./db/open.ts";

const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations/", import.meta.url));

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const db = await openDb(config);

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
    await app.close();
    await db.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ host: config.host, port: config.port });
  console.log(
    `Aurora サーバー：http://${config.host}:${config.port}（${config.env}、認証：${config.authMode}、データベース：${config.database.kind}）`,
  );
}

main().catch((error: unknown) => {
  console.error(
    error instanceof ConfigError
      ? error.message
      : `起動に失敗しました：${error instanceof Error ? error.message : "不明なエラー"}`,
  );
  process.exit(1);
});
