import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MigrationError, loadMigrations, runMigrations } from "./migrate.ts";
import { createPgDb } from "./pg.ts";
import { createPgliteDb } from "./pglite.ts";
import type { Db } from "./types.ts";

const REAL_MIGRATIONS = fileURLToPath(new URL("../../migrations/", import.meta.url));

async function migrationDir(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "aurora-migrations-"));
  for (const [name, sql] of Object.entries(files)) await writeFile(path.join(dir, name), sql);
  return dir;
}

async function tableExists(db: Db, name: string): Promise<boolean> {
  const rows = await db.query<{ present: boolean }>("select to_regclass($1) is not null as present", [name]);
  return rows[0]?.present === true;
}

describe("埋め込みの PostgreSQL（PGlite）", () => {
  let db: Db;
  beforeAll(async () => {
    db = await createPgliteDb();
  });
  afterAll(async () => {
    await db.close();
  });
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
  });

  describe("移行", () => {
    it("本物の移行ファイルが読めて、適用できる", async () => {
      const migrations = await loadMigrations(REAL_MIGRATIONS);
      expect(migrations.length).toBeGreaterThan(0);
      expect(migrations[0]).toMatchObject({
        version: "0001",
        name: "init",
        checksum: expect.stringMatching(/^[0-9a-f]{64}$/),
      });

      const result = await runMigrations(db, migrations);
      expect(result.applied).toContain("0001_init.sql");
      expect(await db.query("select value from aurora_meta where key = 'schema_family'")).toEqual([
        { value: "aurora" },
      ]);
    });

    it("2回目は、何も適用しない", async () => {
      const migrations = await loadMigrations(REAL_MIGRATIONS);
      await runMigrations(db, migrations);
      const second = await runMigrations(db, migrations);
      expect(second.applied).toEqual([]);
      expect(second.skipped).toContain("0001_init.sql");
    });

    it("名前が決まりに合わないファイルを断る", async () => {
      const dir = await migrationDir({ "init.sql": "select 1" });
      await expect(loadMigrations(dir)).rejects.toThrow(MigrationError);
      await rm(dir, { recursive: true });
    });

    it("同じ番号が2つあれば断る", async () => {
      const dir = await migrationDir({ "0010_a.sql": "select 1", "0010_b.sql": "select 1" });
      await expect(loadMigrations(dir)).rejects.toThrow(/同じ番号/);
      await rm(dir, { recursive: true });
    });

    it("適用したあとに書き換えられた移行ファイルを、検出する", async () => {
      const dir = await migrationDir({ "0010_a.sql": "create table a (id int)" });
      await runMigrations(db, await loadMigrations(dir));
      await writeFile(path.join(dir, "0010_a.sql"), "create table a (id int, extra int)");
      await expect(runMigrations(db, await loadMigrations(dir))).rejects.toThrow(/書き換えられて/);
      await rm(dir, { recursive: true });
    });

    it("途中で失敗した移行ファイルは、何も残さない。前に成功したものは残る", async () => {
      const dir = await migrationDir({
        "0010_ok.sql": "create table ok_table (id int)",
        "0020_bad.sql": "create table half_table (id int); select * from table_that_does_not_exist;",
      });
      await expect(runMigrations(db, await loadMigrations(dir))).rejects.toThrow();
      expect(await tableExists(db, "ok_table")).toBe(true);
      expect(await tableExists(db, "half_table")).toBe(false);
      const versions = await db.query<{ version: string }>("select version from schema_migrations order by version");
      expect(versions).toEqual([{ version: "0010" }]);
      await rm(dir, { recursive: true });
    });

    it("あとから入った小さい番号の移行ファイルも、適用する", async () => {
      const dir = await migrationDir({ "0020_b.sql": "create table b (id int)" });
      await runMigrations(db, await loadMigrations(dir));
      await writeFile(path.join(dir, "0010_a.sql"), "create table a (id int)");
      const result = await runMigrations(db, await loadMigrations(dir));
      expect(result.applied).toEqual(["0010_a.sql"]);
      await rm(dir, { recursive: true });
    });

    it("別のサービスの表があるデータベースには、何もせずに止まる", async () => {
      await db.exec("create table users (id int)");
      const migrations = await loadMigrations(REAL_MIGRATIONS);
      await expect(runMigrations(db, migrations)).rejects.toThrow(/この製品のものではない表/);
      expect(await tableExists(db, "schema_migrations")).toBe(false);
      expect(await tableExists(db, "aurora_meta")).toBe(false);
    });
  });

  describe("問い合わせとトランザクション", () => {
    it("bigint は、number で返る", async () => {
      const rows = await db.query<{ n: unknown }>("select 9007199254740991::int8 as n");
      expect(rows[0]?.n).toBe(9007199254740991);
      expect(typeof rows[0]?.n).toBe("number");
    });

    it("安全に扱えない大きさの bigint は、止める", async () => {
      await expect(db.query("select 9007199254740993::int8 as n")).rejects.toThrow(/安全に扱える範囲/);
    });

    it("例外が出たら、トランザクションの中の変更を取り消す", async () => {
      await db.exec("create table t (id int)");
      await expect(
        db.transaction(async (tx) => {
          await tx.query("insert into t (id) values ($1)", [1]);
          throw new Error("途中で失敗");
        }),
      ).rejects.toThrow("途中で失敗");
      expect(await db.query("select id from t")).toEqual([]);
    });

    it("成功したら、確定する。パラメータが渡る", async () => {
      await db.exec("create table t (id int, label text)");
      await db.transaction(async (tx) => {
        await tx.query("insert into t (id, label) values ($1, $2)", [7, "あ"]);
      });
      expect(await db.query("select id, label from t")).toEqual([{ id: 7, label: "あ" }]);
    });
  });
});

describe("埋め込みの PostgreSQL のデータの置き場（開発用）", () => {
  it("親のフォルダがなくても作れる。閉じて開き直しても、データが残る", async () => {
    const base = await mkdtemp(path.join(os.tmpdir(), "aurora-pglite-"));
    const dataDir = path.join(base, "nested", "not-yet", "pglite");
    try {
      const first = await createPgliteDb({ dataDir });
      await first.exec("create table kept (id int)");
      await first.query("insert into kept (id) values ($1)", [42]);
      await first.close();

      const second = await createPgliteDb({ dataDir });
      expect(await second.query("select id from kept")).toEqual([{ id: 42 }]);
      await second.close();
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});

// 本物の PostgreSQL に対して、同じ約束が守られるかを確かめる。ふだんは実行しない。
//   AURORA_TEST_DATABASE_URL=postgres://… corepack pnpm --filter @aurora/server run test
// 空の試験用データベースを指すこと。表は、aurora_test_ で始まる名前だけを作り、終わりに消す。
describe.skipIf(!process.env.AURORA_TEST_DATABASE_URL)("本物の PostgreSQL（pg）", () => {
  let db: Db;
  beforeAll(async () => {
    db = createPgDb(process.env.AURORA_TEST_DATABASE_URL ?? "");
    await db.exec("drop table if exists aurora_test_t");
  });
  afterAll(async () => {
    await db.exec("drop table if exists aurora_test_t");
    await db.close();
  });

  it("bigint は、number で返る。安全に扱えないものは止める", async () => {
    const rows = await db.query<{ n: unknown }>("select 9007199254740991::int8 as n");
    expect(rows[0]?.n).toBe(9007199254740991);
    await expect(db.query("select 9007199254740993::int8 as n")).rejects.toThrow(/安全に扱える範囲/);
  });

  it("例外が出たら取り消し、成功したら確定する", async () => {
    await db.exec("create table aurora_test_t (id int)");
    await expect(
      db.transaction(async (tx) => {
        await tx.query("insert into aurora_test_t (id) values ($1)", [1]);
        throw new Error("途中で失敗");
      }),
    ).rejects.toThrow("途中で失敗");
    expect(await db.query("select id from aurora_test_t")).toEqual([]);
    await db.transaction(async (tx) => {
      await tx.query("insert into aurora_test_t (id) values ($1)", [2]);
    });
    expect(await db.query("select id from aurora_test_t")).toEqual([{ id: 2 }]);
  });
});
