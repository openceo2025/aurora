// データベースへの、小さな入口。本番は pg、開発と試験は埋め込みの PostgreSQL（PGlite）が、同じ形で応える。
// SQL は素のまま書く（ORM は使わない）。パラメータは $1, $2 … で渡す。

/** 1つの接続の中で使えるもの。 */
export interface Queryable {
  /** 1文を実行して、行を返す。パラメータを渡せる。 */
  query<Row extends object = Record<string, unknown>>(text: string, params?: readonly unknown[]): Promise<Row[]>;
  /** パラメータなしで、複数の文をまとめて実行する（移行ファイル用）。 */
  exec(text: string): Promise<void>;
}

export interface Db extends Queryable {
  readonly kind: "pg" | "pglite";
  /** 1つのトランザクションで実行する。例外が出たら、すべて取り消す。入れ子にはできない。 */
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
