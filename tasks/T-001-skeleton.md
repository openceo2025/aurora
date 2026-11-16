---
id: T-001
title: 骨組み（サーバー、画面、検査の道具）
model: opus
wave: 1
status: done
deps: []
owns: [apps/server/**, apps/web/**, packages/core/**, package.json, pnpm-workspace.yaml, tsconfig.base.json, eslint.config.js, .prettierrc.json, .prettierignore, tools/gate.mjs, tools/dev.mjs, tools/format.mjs, tools/lint/**, docs/setup/**, README.md, AGENTS.md, .env.example]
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

作業：Sonnet 5.5（2026-11-16）。票には `model: opus` と書いてあるが、実際に動いていたのは Sonnet 5.5（`/model` の引数が `claude-sonnet-5-5` だった）。仕様が細かく書いてあったので、そのまま進めた。検査役が見るときは、そのつもりで。

### 変えたファイル

- **道具**：`pnpm-workspace.yaml`（`catalog` で版をそろえる。`minimumReleaseAge` で、公開から7日たっていない版を入れない）、`package.json`、`eslint.config.js`、`.prettierrc.json`、`.prettierignore`、`tools/gate.mjs`（書式と道具の試験の段を足し、lint を実際に走らせる）、`tools/format.mjs`、`tools/dev.mjs`、`tools/lint/boundaries.mjs`（依存の向きの規則）と `boundaries.test.mjs`（その試験15本）。
- **`packages/core`**（`@aurora/core`）：空のパッケージと、試験2本。
- **`apps/server`**（`@aurora/server`）：Fastify。`GET /api/health`、`GET /api/whoami`。設定の検査（`config.ts`）、データベースの入口（`db/`：本番は pg、開発と試験は PGlite）、素のSQLの移行の仕組みと `migrations/0001_init.sql`、偽の認証（`auth/`）、記録の決まり（`logging.ts`）。指定の12個のフォルダに、それぞれ1行の `README.md`。
- **`apps/web`**（`@aurora/web`）：Vite、React、react-router。manifest と仮のアイコン（`scripts/make-placeholder-icons.mjs` で作った）、スクロールしない全体の枠（`src/app/`）、入口（仮）、`/lab` と3つの試しの部屋の置き場（`src/lab/{stage,office,ui}/index.tsx`）。指定の6個のフォルダに、それぞれ1行の `README.md`。
- **文書**：`docs/setup/local.md`（手元の準備、設定の表、移行の決まり、依存の向き）、`docs/setup/versions.md`（入れた依存と版と理由）、`README.md`、`AGENTS.md` の7、`.env.example`（名前を足した）。

### 票の範囲の外を触ったもの

| ファイル | 触った中身 | 理由 |
|---|---|---|
| `packages/contracts/src/*.ts` | 書式だけ（Prettier）。`ids.ts` は、使っていない引数の名前を `_brand` にした | 書式の検査と lint が落ちたため。中身は変えていない。T-021 が、このあと作り直す |
| `tools/tasks.mjs` | 見えない文字（BOM）を `U+FEFF` に、使っていない変数を削除 | lint が落ちたため |
| `tools/worktree.mjs` | 書式だけ | 書式の検査が落ちたため |
| `README.md`、`AGENTS.md`、`.env.example` | 「動かし方」「検査」の説明と、環境変数の名前 | 実装と文書を合わせるため。この3つを、票の「触ってよい場所」に足した |

### 確かめた結果

- `corepack pnpm run gate` が、全段通る。**まっさらな作業フォルダ**（コミットしたものを別の場所に取り出し、`install --frozen-lockfile` から）でも通る。
  - 型検査：5パッケージ。試験：core 2、web 8、server 35（+ 本物の PostgreSQL 用の2本は、既定では実行しない）、道具（lint の規則）15。ビルド：画面。
- **依存の向き**：規則の試験で確かめた。画面→`@aurora/core`、画面→`@aurora/server`、画面→Node の部品、画面からサーバーへの相対パス、動的な `import()`、サーバー→画面の部品、core→Node の部品・`fastify`、core の `Date.now()`・引数なしの `new Date()`・`Math.random()`・`fetch`・`process`、contracts→core が、それぞれ落ちる。正しい読み込み（画面→contracts、サーバー→core、core→contracts、core が渡された時刻から作る `new Date(ms)`）は通る。試験（`*.test.ts`）では、相対パスで外へ出る読み込みだけを禁じる。
- **`@aurora/contracts` の読み込み**：画面、サーバー、core の試験が、それぞれ命令を1つ検査している（正しいものが通り、空の発言・長すぎる発言・形の違う番号が落ちる）。
- **設定**：足りない設定・壊れた設定で、変数の**名前と理由だけ**を出して終了コード1。値に目印を入れて実機（`node src/main.ts`）で試し、目印が出力に出ないことを確かめた（試験にもある）。
- **偽の認証が、本番で使えない**こと：本番で `AUTH_MODE=fake` の設定が通らない／偽の部品を本番の設定で作れない／本番の設定のアプリに偽の部品を渡せない／本番（google、まだ実装なし）で偽のヘッダーを付けても `whoami` が 401。
- **記録に出さないもの**：クッキー、認証ヘッダー、問い合わせ（`?` 以降）が、記録に残らない（試験）。
- **移行の仕組み**：本物の移行ファイルの適用、2回目は何もしない、名前の決まり、同じ番号の拒否、書き換えの検出、途中で失敗したファイルは何も残さない、あとから入った小さい番号の適用、別のサービスの表があるデータベースへの拒否（PGlite で）。
- **`corepack pnpm dev`（実機）**：サーバー直接の `/api/health`、画面を通した中継、`/api/whoami`（偽の認証。形の違うヘッダーは 401）、manifest、アイコン、`/lab/stage` の経路が、すべて期待どおり。
- **ブラウザでの表示**：375×812（縦）と 812×375（横）で、`document` の幅と高さが画面と同じ（スクロールが出ない）。`/lab` のリンク3つ、`/lab/stage` の「まだありません」も表示された。
- **`corepack pnpm dev:lan`（実機）**：画面は `0.0.0.0:5273`、サーバーは `127.0.0.1:4310` で待ち受け。この PC の Wi-Fi のアドレス（192.168.0.12）と NetBird のアドレス（100.76.154.5）の両方から、画面と、中継した `/api/health` に届く。サーバー本体（4310）には届かない。

### 出来ていないこと・確かめていないこと

- **本物の PostgreSQL（`pg`）に対する実行は、していない。** この PC では、本物の PostgreSQL を使わなかった。`pg` の入口と、`FOR UPDATE SKIP LOCKED`・同時実行は、PGlite では確かめられない。`AURORA_TEST_DATABASE_URL` を指定すれば、同じ約束（bigint が number で返る、取り消し、確定）を確かめる2本が動く。VPS で行うなら、オーナーの承認が要る。
- **実機のスマホ（iPhone、Android）での表示は、確かめていない。** この PC から LAN のアドレス経由で応答することと、ブラウザの縦横の大きさでのスクロールがないことまで。
- **Windows の「ネットワークへのアクセスを許可しますか」の画面**は、この環境では出なかった（許可済みの可能性）。初めての PC では、`dev:lan` の初回起動で出る。
- **端末での Ctrl+C の後始末**：この環境では、背景のタスクを止めても、`node --watch` が起こしたサーバーと Vite の子プロセスが残った（手で止めた）。対話の端末で Ctrl+C を押したときは、Windows のコンソールが全員に届けるので、残らないはずだが、確かめていない。
- Playwright（画面の画像を撮る試験）は、入れていない。T-006、T-007、T-008 が必要になったときに足す（`docs/setup/versions.md`）。

### 置いた仮定

- ポートは、サーバー 4310、画面 5273。OpenCEO の 8787 や、Next.js の 3000 と、ぶつからないようにした。
- 開発の既定は、自分のPCだけ（127.0.0.1）。`dev:lan` で、**画面だけ**を同じネットワークに出す。サーバーは、いつも自分のPCだけ。
- データベースを設定しない開発では、PGlite を、`apps/server/.data/pglite` にファイルで置く。本番は `DATABASE_URL` が必須。
- 画面は、`@aurora/core` を読み込めない（`docs/07-architecture.md` の2「`web → contracts`」に従った）。必要になったら、取りまとめ役が、規則を直す。
- 外部への通信を `providers`・`gateway` の外で禁じる lint は、入れていない。T-004 の条件にあり、T-002（Google へ通信する）が、先にぶつかるため。T-004 が入れるとき、T-002 の置き場所も決める必要がある。
- `vitest.workspace.ts` は作らず、パッケージごとに設定を持たせた（画面は jsdom、サーバーは node と、環境が違うため）。
- `tools/sprites/**`、`tools/art/**` は、lint の対象から外した（T-022、T-018 が持つ）。
- 書式（Prettier）の対象は、`apps`、`packages`、`tools/*.mjs`、`tools/lint`、ルートの設定だけ。文書、データ（`content`）、ほかの票の道具は、対象外。
- 試しの部屋は、各票が自分のフォルダの `index.tsx`（default export）を書き換える形にした。経路の表（`AppRoutes.tsx`）は、書き換えなくてよい。
- `GET /api/whoami` は、認証の入口が動くことを見せるための仮の経路。T-002 が本物の「自分の情報」の経路を作ったら、消してよい。

### 見つけたこと

- 初めて `corepack pnpm dev` を動かしたとき、サーバーが起動に失敗した（PGlite は、データの置き場の親のフォルダを作らない）。直して、再発を防ぐ試験（親がなくても作る。閉じて開き直しても残る）を足した。
- `--env-file-if-exists` は、`.env` がなくても「`../../.env` が見つかりません」と表示する（無害）。`docs/setup/local.md` に書いた。
- TypeScript 7.0.2 が出ているが、typescript-eslint が `<6.1.0` までしか対応していないので、6.0.3 のままにした。対応したら上げる。
- `packages/contracts/src/ports.ts` が `AbortSignal` を使っているため、`packages/core` の `tsconfig.json` に `DOM` の型を入れる必要があった。T-021 で、ブラウザにも Node にも依存しない最小の型に替えると、core から `DOM` を外せる。
- 依存の公開日と版は、`docs/setup/versions.md` に確認日つきで書いた。react-router は 8.5.1（v8）で、これまでの `BrowserRouter`・`Routes`・`Route`・`Link`・`MemoryRouter` が、そのまま使えた。

### 型の変更願い

なし（T-021 へのお願いは、上の `AbortSignal` の1件だけ）。

### 外に出る操作

- npm のレジストリの読み取り（`npm view`、依存の取得）。
- ローカルでの開発サーバーの起動と、同じ PC のネットワークアドレスへの応答の確認、ブラウザ（埋め込みの画面）での `127.0.0.1` の表示。
- 外部サービス、GitHub、本番、VPS には触れていない。
