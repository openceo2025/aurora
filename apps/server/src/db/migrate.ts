// 素のSQLの移行ファイル（apps/server/migrations/NNNN_name.sql）を、番号の順に適用する。
//
// 決まり：
//   - 1つの移行ファイルは、1つのトランザクションで適用する。途中で失敗したら、そのファイルは何も残らない。
//   - 適用した移行ファイルは書き換えない。中身の指紋（sha256）を記録し、変わっていたら止める。
//   - 番号は、票ごとに決めてある（0010 users、0020 ledger …）。あとから入った小さい番号も、適用する。
//   - 移行ファイルは、CREATE INDEX CONCURRENTLY のような、トランザクションの外でしか動かない文を含めない。
//   - 空のデータベースにだけ、はじめの移行を適用する。別のサービスのデータベースを指していたら、何もせずに止まる。
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "./types.ts";

export interface Migration {
  readonly version: string;
  readonly name: string;
  readonly file: string;
  readonly sql: string;
  readonly checksum: string;
}

export interface MigrationResult {
  readonly applied: readonly string[];
  readonly skipped: readonly string[];
}

export class MigrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MigrationError";
  }
}

const FILE_PATTERN = /^(\d{4})_([a-z0-9_]+)\.sql$/;

// 同時に2つのプロセスが移行を始めても、順番に実行させるための番号（アドバイザリロック）。
const LOCK_KEY = 7_302_411;

export async function loadMigrations(dir: string): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((file) => file.endsWith(".sql")).sort();
  const seen = new Set<string>();
  const migrations: Migration[] = [];
  for (const file of files) {
    const match = FILE_PATTERN.exec(file);
    const version = match?.[1];
    const name = match?.[2];
    if (version === undefined || name === undefined) {
      throw new MigrationError(`移行ファイルの名前が決まりに合いません：${file}（0010_name.sql の形）`);
    }
    if (seen.has(version)) throw new MigrationError(`同じ番号の移行ファイルが2つあります：${version}`);
    seen.add(version);
    const sql = (await readFile(path.join(dir, file), "utf8")).replace(/\r\n/g, "\n");
    migrations.push({ version, name, file, sql, checksum: createHash("sha256").update(sql).digest("hex") });
  }
  return migrations;
}

async function assertSafeToStart(db: Db): Promise<void> {
  const known = await db.query<{ present: boolean }>(
    `select to_regclass('public.schema_migrations') is not null as present`,
  );
  if (known[0]?.present) return;
  const tables = await db.query<{ count: number }>(
    `select count(*)::int as count from information_schema.tables where table_schema = 'public'`,
  );
  if ((tables[0]?.count ?? 0) > 0) {
    throw new MigrationError(
      "接続先のデータベースに、この製品のものではない表があります。DATABASE_URL が、別のサービスのデータベースを指していないか確かめてください。移行は行いません。",
    );
  }
}

export async function runMigrations(db: Db, migrations: readonly Migration[]): Promise<MigrationResult> {
  await assertSafeToStart(db);
  await db.exec(`
    create table if not exists schema_migrations (
      version text primary key,
      name text not null,
      checksum text not null,
      applied_at timestamptz not null default now()
    )
  `);

  const applied: string[] = [];
  const skipped: string[] = [];
  for (const migration of migrations) {
    const outcome = await db.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);
      const done = await tx.query<{ checksum: string }>("select checksum from schema_migrations where version = $1", [
        migration.version,
      ]);
      if (done[0]) {
        if (done[0].checksum !== migration.checksum) {
          throw new MigrationError(
            `適用したあとの移行ファイルが、書き換えられています：${migration.file}。直したいときは、新しい番号の移行ファイルを足してください。`,
          );
        }
        return "skipped" as const;
      }
      await tx.exec(migration.sql);
      await tx.query("insert into schema_migrations (version, name, checksum) values ($1, $2, $3)", [
        migration.version,
        migration.name,
        migration.checksum,
      ]);
      return "applied" as const;
    });
    (outcome === "applied" ? applied : skipped).push(migration.file);
  }
  return { applied, skipped };
}
