# 入れた技術と版

確認日：2026-11-17（T-006・T-007・T-008の追記）。出どころ：npm のレジストリ（`npm view`）の、版・公開日・ライセンス欄。既存の依存のライセンス全文は未読。T-008のPlaywright、T-007のPixiJS、T-006・T-007のweb直接依存のzodは、インストール済みパッケージのLICENSE全文を確認した。

## 版の決め方

- **公開から7日以上たった、最新の安定版**を選んだ（`pnpm-workspace.yaml` の `minimumReleaseAge: 10080` が、これを機械で守らせる）。公開直後の版に混ざる事故を避けるため。
- 複数のパッケージで使うもの（`typescript`、`vitest`、`zod`、`@types/node`）は、`pnpm-workspace.yaml` の `catalog` に版を書き、各 `package.json` には `"catalog:"` と書く。版をそろえる場所は、そこ1か所。
- 依存を足すときは、この表に、理由とライセンスを足す（AGENTS.md の3）。

## 動かす環境

| もの | 版 | 補足 |
|---|---|---|
| Node.js | 24 以上（確認：24.16.0） | サーバーは、TypeScript を、そのまま Node で動かす（型の取り除きだけ。`erasableSyntaxOnly` で、取り除けない書き方を禁じてある）。そのため、読み込みの `import` に `.ts` を付ける |
| pnpm | 11.20.0（`packageManager`） | いつも `corepack pnpm …` で呼ぶ |
| TypeScript | 6.0.3（固定） | 7.0.2 も出ているが、typescript-eslint が `<6.1.0` までしか対応していない。対応したら上げる |

## 依存

| 名前 | 版 | ライセンス | どこで | なぜ必要か／なぜほかでないか |
|---|---|---|---|---|
| fastify | 5.12.8 | MIT | server | HTTP の入口。TypeScript に強く、出来事の流れ（SSE）も扱える。OpenCEO と同じ系統で、どのモデルも書き慣れている |
| pg | 8.23.1 | MIT | server | 本番の PostgreSQL への接続。最も使われている。`postgres`（porsager）でも足りるが、どのモデルも書き慣れているほうを選んだ |
| zod | 4.6.7 | MIT | contracts、server、web | 境界の入力の検査（AGENTS.md の5）。型の言い切り（`as`）で検査の代わりにしない |
| @electric-sql/pglite | 0.5.15 | Apache-2.0 | server（開発用） | 埋め込みの PostgreSQL。DB サーバーなしで、試験と手元の開発ができる（通常の試験はオフライン）。SQLite では、`FOR UPDATE SKIP LOCKED`、アドバイザリロックなど、PostgreSQL 固有の動きを確かめられない。本番には入れない |
| react、react-dom | 19.3.1 | MIT | web | 画面 |
| react-router | 8.5.1 | MIT | web | 経路（試しの部屋、各機能の画面）。入れ子の経路とリンクを、標準的な形で書ける |
| vite | 8.3.6 | MIT | web | 画面の開発サーバーとビルド。`/api` をサーバーへ中継する |
| @vitejs/plugin-react | 6.2.1 | MIT | web | Vite で React を扱う |
| vitest | 5.1.0 | MIT | 全体 | 試験。Vite と同じ変換で動く |
| jsdom | 31.0.0 | MIT | web（試験） | 画面の試験で、ブラウザの代わりをする |
| @testing-library/react、@testing-library/dom | 16.3.3、10.4.2 | MIT | web（試験） | 画面を、利用者の見え方で検査する |
| eslint、@eslint/js | 10.14.0、10.0.1 | MIT | 全体 | lint。依存の向きの規則（`tools/lint/boundaries.mjs`）も、これの上で動く |
| typescript-eslint | 8.72.1 | MIT | 全体 | TypeScript の lint |
| eslint-plugin-react-hooks | 7.1.1 | MIT | web | React の hooks の誤りを止める |
| globals | 17.14.0 | MIT | 全体 | lint の、実行環境ごとの標準の名前の一覧 |
| prettier | 3.9.10 | MIT | 全体 | 書式。複数のモデルが書いても、差分に書式の違いが混ざらないようにする |
| @types/node | 24.19.2 | MIT | server、web（設定ファイルだけ） | Node の型。実行環境（24）に合わせた版 |
| @types/pg、@types/react、@types/react-dom | 8.23.1、19.3.0、19.3.0 | MIT | server、web | 型 |

| @playwright/test | 1.65.0 | Apache-2.0 | web（別実行の画面検査） | T-008で追加。UI・ADV・箱庭の実ブラウザ検査を共用。ブラウザは通常のgateには入れない |
| pixi.js | 8.22.0（~8.22.0） | MIT | web | T-007指定の箱庭描画。React DOMだけでは、多数の絵の束、重なり順、カメラを毎コマ更新する負荷が高い。8.23.0は公開7日未満のためminimumReleaseAgeにより除外し、規則を守る8.22を採用 |

## 入れていないもの

| もの | 理由 |
|---|---|
| ORM（Drizzle など） | 素のSQLの移行ファイルで足りる（docs/07-architecture.md の3） |
| pino（直接） | Fastify が内部で使う。記録の設定は Fastify の `logger` で渡す |

| 外部のUI部品集 | T-008の共通部品を自前で実装済み |
| Service Worker の道具 | 通知の票が足す |

## 上げるとき

- `corepack pnpm update --latest <名前>` で、1つずつ。`minimumReleaseAge` により、公開から7日たっていない版は選ばれない。
- 上げたら、この表の版と確認日を直し、`corepack pnpm run gate` を通す。
