import type { Config } from "../config.ts";
import { createPgDb } from "./pg.ts";
import { createPgliteDb } from "./pglite.ts";
import type { Db } from "./types.ts";

/** 設定に合わせて、データベースの入口を開く。 */
export async function openDb(config: Config): Promise<Db> {
  if (config.database.kind === "pg") return createPgDb(config.database.url);
  return createPgliteDb(config.database.dir === null ? {} : { dataDir: config.database.dir });
}
