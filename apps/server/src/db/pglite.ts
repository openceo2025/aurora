import { mkdir } from "node:fs/promises";
import path from "node:path";
import { INT8_OID, parseInt8 } from "./int8.ts";
import type { Db, Queryable } from "./types.ts";

export interface PgliteOptions {
  /** データの置き場。省くと、メモリの中だけ（プロセスが終わると消える）。 */
  readonly dataDir?: string;
}

/** PGlite の本体と、トランザクションの中で、共通に使える部分。 */
interface PgliteRunner {
  query<Row>(text: string, params?: unknown[]): Promise<{ rows: Row[] }>;
  exec(text: string): Promise<unknown>;
}

/**
 * 埋め込みの PostgreSQL（PGlite）。開発と試験で使う。本番には使わない。
 * 1つの接続しか持たないので、同時実行の試験はできない（それは本物の PostgreSQL で行う）。
 */
export async function createPgliteDb(options: PgliteOptions = {}): Promise<Db> {
  // 本番の環境では、この部品を入れない（devDependencies）。使うときにだけ読み込む。
  const { PGlite } = await import("@electric-sql/pglite");
  // PGlite は、親のフォルダを作らない。先に作っておく。
  if (options.dataDir !== undefined) await mkdir(path.dirname(options.dataDir), { recursive: true });
  const db = await PGlite.create(options.dataDir, { parsers: { [INT8_OID]: parseInt8 } });

  const queryable = (run: PgliteRunner): Queryable => ({
    async query<Row extends object>(text: string, params?: readonly unknown[]) {
      const result = await run.query<Row>(text, params ? [...params] : undefined);
      return result.rows;
    },
    async exec(text: string) {
      await run.exec(text);
    },
  });

  return {
    kind: "pglite",
    ...queryable(db),
    transaction: (fn) => db.transaction((tx) => fn(queryable(tx))),
    async close() {
      await db.close();
    },
  };
}
