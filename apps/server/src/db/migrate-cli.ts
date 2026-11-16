// 移行を、手で実行する入口。  corepack pnpm --filter @aurora/server run migrate
// 本番のデータベースに向けて実行するのは、オーナーが、その操作を承認したときだけ（AGENTS.md の6）。
import { fileURLToPath } from "node:url";
import { ConfigError, loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "./migrate.ts";
import { openDb } from "./open.ts";

const MIGRATIONS_DIR = fileURLToPath(new URL("../../migrations/", import.meta.url));

try {
  const config = loadConfig(process.env);
  console.log(`移行を行います（${config.env}、データベース：${config.database.kind}。接続先の値は表示しません）`);
  const db = await openDb(config);
  try {
    const result = await runMigrations(db, await loadMigrations(MIGRATIONS_DIR));
    console.log(`適用：${result.applied.length ? result.applied.join("、") : "なし"}`);
    console.log(`すでに適用済み：${result.skipped.length}件`);
  } finally {
    await db.close();
  }
} catch (error) {
  console.error(
    error instanceof ConfigError
      ? error.message
      : `移行に失敗しました：${error instanceof Error ? error.message : "不明なエラー"}`,
  );
  process.exitCode = 1;
}
