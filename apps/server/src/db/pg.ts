import pg from "pg";
import { INT8_OID, parseInt8 } from "./int8.ts";
import type { Db, Queryable } from "./types.ts";

export interface PgOptions {
  readonly max?: number;
  /** 使っていない接続で起きた通信の失敗。既定では、メッセージだけを標準エラーへ出す（接続先は出さない）。 */
  readonly onError?: (error: Error) => void;
}

/** 本番用。接続先は、環境変数 DATABASE_URL から渡される。 */
export function createPgDb(connectionString: string, options: PgOptions = {}): Db {
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? 10,
    types: {
      // 差し替えるのは、文字の形（text）の int8 だけ。バイナリの形は、pg の標準のまま。
      getTypeParser: ((oid: number, format: "text" | "binary" = "text") =>
        oid === INT8_OID && format === "text"
          ? parseInt8
          : format === "binary"
            ? pg.types.getTypeParser(oid, "binary")
            : pg.types.getTypeParser(oid, "text")) as typeof pg.types.getTypeParser,
    },
  });
  pool.on("error", (error) => {
    (options.onError ?? ((e: Error) => console.error(`データベース接続のエラー：${e.message}`)))(error);
  });

  const queryable = (run: pg.Pool | pg.PoolClient): Queryable => ({
    async query<Row extends object>(text: string, params?: readonly unknown[]) {
      const result = await run.query(text, params ? [...params] : undefined);
      return result.rows as Row[];
    },
    async exec(text: string) {
      await run.query(text);
    },
  });

  return {
    kind: "pg",
    ...queryable(pool),
    async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      // 取り消しに失敗した接続は、状態が分からないので、プールに戻さずに捨てる。
      let broken: Error | undefined;
      try {
        await client.query("begin");
        const result = await fn(queryable(client));
        await client.query("commit");
        return result;
      } catch (error) {
        try {
          await client.query("rollback");
        } catch (rollbackError) {
          // 取り消しに失敗しても、元のエラーを返す。
          broken = rollbackError instanceof Error ? rollbackError : new Error("取り消しに失敗しました");
        }
        throw error;
      } finally {
        client.release(broken);
      }
    },
    async close() {
      await pool.end();
    },
  };
}
