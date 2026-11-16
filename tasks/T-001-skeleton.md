---
id: T-001
title: 骨組み（サーバー、画面、検査の道具）
model: opus
wave: 1
status: in_progress
deps: []
owns: [apps/server/**, apps/web/**, packages/core/**, package.json, pnpm-workspace.yaml, tsconfig.base.json, eslint.config.js, .prettierrc.json, .prettierignore, vitest.workspace.ts, tools/gate.mjs, docs/setup/**]
---

## 目的

ほかの全員が、同時に、ぶつからずに作業を始められる土台を置く。中身は作らない。

## 読むもの

- [AGENTS.md](../AGENTS.md)
- [docs/07-architecture.md](../docs/07-architecture.md)（2〜5、10）
- `packages/contracts/src/`（全部）

## やること

1. **道具**：ESLint、Prettier、Vitest を入れ、`gate` の各段（lint、試験、ビルド）が実際に動くようにする。依存の向き（AGENTS.md の5）を lint で検査する。
2. **`packages/core`**：空のパッケージ（`@aurora/core`）。`src/index.ts` と、試験が1本動く状態。
3. **`apps/server`**（`@aurora/server`）：
   - Fastify。`GET /api/health` が版と時刻を返す。
   - 設定は環境変数から読み、zodで検査する。足りなければ、名前だけを挙げて止まる（値を出さない）。
   - PostgreSQL への接続と、素のSQLの移行ファイルを順に当てる仕組み（`migrations/0001_init.sql` は空の印の表だけ）。
   - 試験は、データベースのサーバーなしで動く（埋め込みのPostgreSQL互換を使う。選んだものと理由を報告に書く）。
   - 開発と試験では、偽の利用者でログインした状態にできる（本物の認証は T-002）。本番の設定では、偽の利用者を使えないことを試験する。
   - フォルダを切っておく：`src/api`、`src/auth`、`src/users`、`src/ledger`、`src/gateway`、`src/providers`、`src/jobs`、`src/events`、`src/commands`、`src/director`、`src/projects`、`src/market`。それぞれ `README.md` 1行（何を置くか、どの票の持ち場か）。
4. **`apps/web`**（`@aurora/web`）：
   - React、Vite、TypeScript。ホーム画面に追加できる構成（manifest、アイコンは仮）。
   - 経路：`/`（仮の扉）、`/lab`（試しの部屋の一覧）、`/lab/stage`、`/lab/office`、`/lab/ui`（それぞれ「まだありません」）。
   - フォルダを切っておく：`src/net`、`src/stage`、`src/diorama`、`src/ui`、`src/features`、`src/lab`。
   - 画面全体が縦横にスクロールしない枠。切り欠きとホームバーを避ける。
5. **動かし方**：`corepack pnpm dev` で、サーバーと画面が両方起きる。手元のスマホから同じLANで開ける（待ち受けるアドレスを設定で替えられる）。
6. **記録**：入れた依存と版、選んだ理由を `docs/setup/versions.md` に、確認日つきで書く。手元の準備の手順を `docs/setup/local.md` に書く。

## やらないこと

- ログイン、台帳、生成、画面の中身。フォルダとつなぎ口だけを作る。
- `packages/contracts` の変更。

## 出来上がりの条件

- `corepack pnpm run gate` が、型検査・lint・試験・ビルドの全段を実際に走らせて通る。
- `apps/web` と `apps/server` の両方が `@aurora/contracts` を読み込んでいる（試験で、命令を1つ検査している）。
- `apps/web` から `packages/core` や `apps/server` を読み込むと、lint が落とす（落ちる例を試験にする）。
- 設定が足りないとき、値を出さずに名前だけを挙げて止まる。
- 新しい作業フォルダで `corepack pnpm install --frozen-lockfile` と `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
corepack pnpm dev
```

## 報告
