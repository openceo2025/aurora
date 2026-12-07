# 手元の準備

## 必要なもの

- Node.js 24 以上と Git。PowerShell でも bash でも、同じ命令で動く。
- pnpm は、入れなくてよい。いつも `corepack pnpm …` で呼ぶ（corepack は Node に付いている）。

## はじめに

```bash
corepack pnpm install
```

新しい作業フォルダ（`corepack pnpm run worktree new T-xxx`）では、自動で `install --frozen-lockfile` まで済む。

## 動かす

```bash
corepack pnpm dev
```

| | 場所 | 補足 |
|---|---|---|
| 画面 | http://127.0.0.1:5273 | `/lab` に、試しの部屋の一覧がある |
| サーバー | http://127.0.0.1:4310 | `/api/health`（版と時刻）、`/api/whoami`（偽の認証） |

- データベースは、設定しなければ、埋め込みの PostgreSQL（PGlite）が、`apps/server/.data/pglite` に、ファイルで残る。消せば、最初からやり直せる。起動のたびに、移行を適用する。
- 「`../../.env not found. Continuing without it.`」と出るのは、`.env` を作っていないだけ。問題ない。
- ファイルを書き換えると、サーバーも画面も、自動で読み直す。
- 止めるときは、Ctrl+C。

### 汐灯港を歩かずに見回す

通常の `/` と試しの部屋 `/lab/world` で開く。DeepInfraの鍵は不要。街・ギャラリー・社員・三つの建設用地はすべて同梱した。街をドラッグし、建物または社員を押す。相談で企画を残し、机で文章を直し、作品を街に出す。空地では社名を入力して設立する。端末のIndexedDBに会社・作品・社員設定・コインを保存する。タイトルの三つのファイルに分けて自動保存する。同じブラウザ・同じオリジンで「続きから」を選ぶと、序章を含め保存した場面を再開できる。以前の街はファイル1に入り、一度だけ自分の名前を入力して再開する。街の設定からファイル選択へ戻れる。消去は対象ファイルと名前を確認して確定する。

過去のオンライン制作記録は設定内のリンクから確認できる。下記の旧ADVの制作・試験手順は対応する試験室・オンライン記録用。

### スマホから開く

```bash
corepack pnpm dev:lan
```

1. 画面だけが、同じネットワークに公開される（`0.0.0.0:5273`）。サーバーは、いつも自分のPCだけ（`127.0.0.1:4310`）。スマホは画面に入り、画面が `/api` を中継する。
2. PCのアドレスを調べる（PowerShell の `ipconfig`。Wi-Fi の IPv4。NetBird を使っているなら、その `wt0` のアドレスでもよい）。
3. スマホのブラウザで `http://<PCのアドレス>:5273` を開く。
4. 初めて起動したとき、Windows が「ネットワークへのアクセスを許可しますか」と尋ねる。**プライベートネットワークだけ**を許可する。
5. 開発の間は、**偽のログインが有効**。同じネットワークの誰でも、偽の利用者になれる。自分が信用できるネットワークでだけ使う。
6. 暗号化されていない（http の）ページは、ホーム画面に「アプリとして」は入れられない（ショートカットとしては追加できる）。通知など、アプリとしての動きの確認は、VPS に出してから行う。

## 検査

```bash
corepack pnpm run gate
```

次の順に、止まるまで実行する。通常の検査は、すべてオフライン。

| 段 | 中身 | 単独で動かす |
|---|---|---|
| タスク票の検査 | `tasks/T-*.md` の項目 | `corepack pnpm run tasks:check` |
| 書式の検査 | Prettier（`apps`、`packages`、`tools/*.mjs`、`tools/lint`、ルートの設定） | 検査 `corepack pnpm run format:check`／直す `corepack pnpm run format` |
| 型検査 | 全パッケージの `tsc` | `corepack pnpm -r run typecheck` |
| lint | ESLint。依存の向きと、`packages/core` の純粋さを含む | `corepack pnpm run lint` |
| 道具の試験 | lint の規則そのものの試験（`tools/lint`） | `corepack pnpm run test:tools` |
| 試験 | 全パッケージの Vitest | `corepack pnpm -r run test`、1つだけ：`corepack pnpm --filter @aurora/server run test` |
| データの検査 | 各パッケージの `content:check`（T-013 が足す） | `corepack pnpm -r run content:check` |
| ビルド | 画面（Vite）のビルド | `corepack pnpm --filter @aurora/web run build` |
| 空白の検査 | main から分かれたあとの差分に、行末の空白がないか | `git diff --check main` |

## 設定（環境変数）

`.env.example` を `.env` にコピーして、値を入れる。`.env` は Git に入れない。サーバーは、足りない・正しくない設定があると、**変数の名前と理由だけ**を出して止まる（値は出さない）。

| 名前 | 既定 | 本番 | 補足 |
|---|---|---|---|
| `NODE_ENV` | development | production | `development`、`test`、`production` |
| `HOST`、`PORT` | 127.0.0.1、4310 | | サーバーの待ち受け |
| `AUTH_MODE` | fake | **必須。`google`** | `fake` は、開発と試験だけの偽の認証。本番の設定では、起動しない |
| `DATABASE_URL` | なし（PGlite） | **必須** | `postgres://…`。本番は、必ず設定する |
| `SESSION_SECRET` | 起動ごとに自動 | **必須（32文字以上）** | |
| `PUBLIC_ORIGIN` | http://localhost:5273 | **必須** | 道筋を付けない（`https://example.test`）。`https://` か `http://` だけ。本番では `https://` だけ |
| `LOG_LEVEL` | info（試験は silent） | | |
| `MIGRATE_ON_START` | true（本番は false） | | 起動時に、移行を適用するか |
| `PGLITE_DIR` | `apps/server/.data/pglite` | | 開発用のデータの置き場 |
| `WEB_HOST`、`WEB_PORT` | 127.0.0.1、5273 | | 画面の開発サーバー。`dev:lan` は `WEB_HOST=0.0.0.0` |
| `AURORA_SERVER_ORIGIN` | http://127.0.0.1:4310 | | 画面が `/api` を中継する先 |

## データベースと移行

- 移行ファイルは、`apps/server/migrations/NNNN_name.sql`（素のSQL）。番号の順に適用する。
- **番号は、票ごとに決めてある。** 0010 users（T-002）、0020 ledger（T-003）、0030 jobs（T-004）、0040 events（T-005）、0050 projects（T-012）。足りなくなったら、同じ票の番号の続き（0011、0012 …）を使う。
- 1つのファイルは、1つのトランザクションで適用する。途中で失敗したら、そのファイルは何も残らない。
- **適用したあとのファイルは、書き換えない。** 指紋（sha256）を記録しているので、書き換えると止まる。直したいときは、新しい番号で足す。
- `CREATE INDEX CONCURRENTLY` など、トランザクションの外でしか動かない文は、移行ファイルに書かない。
- 空のデータベースにだけ、はじめの移行を適用する。別のサービスの表がある（Mind Atlas のデータベースを指してしまった、など）ときは、何もせずに止まる。
- 手で移行する：`corepack pnpm --filter @aurora/server run migrate`。**本番のデータベースに向けて実行するのは、オーナーが承認したときだけ**（AGENTS.md の6）。
- 本物の PostgreSQL でも、同じ約束が守られるかを確かめたいとき（ふだんは実行しない）：空の試験用データベースを用意して、`AURORA_TEST_DATABASE_URL=postgres://… corepack pnpm --filter @aurora/server run test`。同時実行の試験は、PGlite（接続が1つ）では出来ないので、こちらで行う。

## 試験の置き方

- 試験は、コードの隣に `*.test.ts`（画面は `*.test.tsx`）で置く。`import { describe, expect, it } from "vitest"` と、明示して読み込む（グローバルに頼らない）。
- 画面の試験は、`@testing-library/react` で、利用者の見え方（見出し、リンク、文字）から検査する。経路は `MemoryRouter` で包む（`apps/web/src/app/AppRoutes.test.tsx` が見本）。
- サーバーの試験は、`app.inject()` で、ポートを開かずに検査する（`apps/server/src/app.test.ts` が見本）。データベースが要るときは、`createPgliteDb()`（メモリ）を使う（`apps/server/src/db/db.test.ts` が見本）。
- 時刻は `buildApp({ now })` で渡す。`new Date()` を直接使わない。

## 依存の向き

lint が、次を守らせる（`tools/lint/boundaries.mjs`、試験は `tools/lint/boundaries.test.mjs`）。

| 置き場 | 読み込める | 読み込めない |
|---|---|---|
| `packages/contracts` | `zod` | ほかのすべて、Node の部品 |
| `packages/core` | `@aurora/contracts` | ほかのすべて、Node の部品。`Date.now()`、引数なしの `new Date()`、`Math.random()`、`fetch`、`process` などにも触れない（純粋） |
| `apps/server` | `@aurora/core`、`@aurora/contracts`、サーバー用の部品 | `@aurora/web`、`react`、`react-dom`、`react-router`、`vite`、`pixi.js` |
| `apps/web` | `@aurora/contracts`、画面用の部品 | `@aurora/core`、`@aurora/server`、Node の部品、`fastify`、`pg` |
| どこでも | 自分のフォルダの中の相対パス | 相対パスで、自分のパッケージの外（`../../../server/…`）を読む |

試験（`*.test.ts`）は、最後の1行（相対パスで外へ出ない）だけ守ればよい。

## ポート

| ポート | 何が使うか |
|---|---|
| 5273 | 画面の開発サーバー（`strictPort`。使われていたら、ほかのポートに逃げず、止まる） |
| 4310 | サーバー |

使われているときは、`netstat -ano | findstr :5273` で、使っているプロセスを探す。

## 初版の制作を手元で試す

開発用PowerShellでサーバーを起動する。127.0.0.1専用で、試用利用者と埋め込みDBを `apps/server/.data/local-story/` に置く。生成された文章は偽の提供元による見本で、発表先もゲーム内の状態だけが変わる。

```powershell
$env:AURORA_LOCAL_STORY = '1'
$env:HOST = '127.0.0.1'
corepack pnpm --filter '@aurora/server' start
```

画面側は通常の開発サーバーを使う。制作のHTTP確認では、`home.create` で「支える」の拠点を作り、`project.start` に品目 `story` を指定する。完成した本文は `GET /api/view` の作品から開ける。

箱庭を画面から試すには、ルートで `$env:AURORA_LOCAL_STORY = '1'` を設定して `corepack pnpm run dev` を実行し、`http://127.0.0.1:5273/home` で「率いる」を選ぶ。「事務所に入る」から秘書に相談して診断かミニゲームを選び、完成作品を試してから「ゲームセンターに発表」を押す。診断の試用見本は休日と創作の2種類。ミニゲームの試用見本は「霧の灯台」と「真夜中の温室」で、手がかりから二つの選択を合わせて解く。

両方の拠点の「街へ出る」から共通の地図へ進む。広場の一覧には書店の物語とゲームセンターの診断・ミニゲームが並ぶ。利用条件に同意済みの別の利用者が作品を開ける。AI住民と利用者の反応は作品の中で別々に表示する。

書店とゲームセンターでは新着、今日の順位、昨日の順位を切り替えられる。順位は日本時間でその日にAI住民が購入した件数の順で、同数の場合は作品IDで順序を固定する。取り下げた作品は一覧に出ない。

利用条件に同意した別の利用者が作品の詳細から拍手を送れる。無料で、一作品一回、日本時間で一日に10件まで。作品への拍手数は作者の拠点にも届く。

箱庭の派遣会社通りで制作担当を雇える。候補は3人で、費用は1人300コイン。雇った人物は事務所に加わり、診断やミニゲームを頼むときに担当を選べる。仕事に使うエネルギーは従来どおり。

箱庭で空いている担当がいれば、進行中の仕事と別の依頼を預けられる。「仕事一覧」で担当と工程を確かめ、完成した作品を一つずつ開いて発表できる。生成の実行は既存の待ち行列と原価制限を通る。

初めて拠点に入ると、選んだつくり手の挨拶が始まる。「支える」では物語の題を選び、「率いる」では作品を作るか先に街を見るかを選ぶ。最初の作品を発表してから街を経由して拠点に入り直すと、発表後の短い会話がある。場面を終えた記録は拠点ごとに保存する。

日本時間の前日に発表または反応があった作品があれば、次に拠点を開いたときに「昨日の結果」が出る。AI住民と利用者の反応、獲得コイン、購入があった代表作の会場内順位を出し、届いた評があれば次の提案に使う。読了は日付・拠点ごとに保存する。

最初の拍手が届いたADVと、初めてAI住民に購入された箱庭に、それぞれ一度だけ会話が出る。発表の場面と未読の「昨日の結果」があればそちらから先に開く。

### 汐灯港の依頼・文章・街に出すこと、社員との相談をサーバーで試す（T-081、T-088、T-091）

上の物語のローカル試用（`AURORA_LOCAL_STORY=1`）のサーバーは、港の作品も受け付ける。画面の港はまだ端末の記録だけを使うので、HTTPで試す。文章は模擬の書き手が依頼文から作る。外部のAIは呼ばない。

1. `POST /api/command` に `harbour.commission`（`workId` は自分で作るUUID、`companyId` は `studio`、`kind` は `text`、`brief` は1〜1600字）を送る。`commandId` もUUID。
2. 数秒後に `GET /api/view` の `harbour.works` で、作品が `drafted` になり、題名と本文が入る。
3. `harbour.edit`（`workId`・`title`・`body`）で直し、`harbour.release`（`workId`）で街に出す。お祝いの120コインがサーバーの台帳に入り、`wallet.coins` に出る。

- 偽の認証の利用者を替えるには、要求に `x-dev-user: <UUID>` を付ける。試用の利用者以外は、利用条件への同意（`profile.accept`）が先に要る。
- 同じ `workId` の再送は同じ作品になる。命令の結果は `commandId` ごとに1回だけ確定する。
- 2026-12-08より前のローカルのデータベースにある本は、移行 `0150_harbour_works` で作品に移る（謎解きの答えは本文の末尾に「答え：…」として残る）。前の形の出来事（`harbour.book_changed`）は画面が読み飛ばす。
- 端末のコインや航海記録は、サーバーへ移さない。命令にコインや残高を書くと断られる。
- 会社は最初の制作室（`studio`）だけ。設立・道具・資料棚・改訂・社員の設定は、まだ端末の記録にある。

社員との相談も、同じサーバーで試せる（T-091）。返事は模擬の社員が作る。外部のAIは呼ばない。

1. `harbour.talk`（`consultId` と `turnId` は自分で作るUUID、`companyId` は `studio`、`text` は1〜600字）を送る。
2. 数秒後に `GET /api/view` の `harbour.consults` で、相談が `open` になり、発言と返事（最初は質問）が入る。返事を待つ間は `waiting` で、発言はまだ入らない。
3. 質問に答える（選択肢か「おまかせ」）と、企画（`plan`）が入る。
4. `harbour.accept_plan`（`consultId`、`workId` は自分で作るUUID）で、企画の作品を頼む。あとは上の作品と同じく、文章になり、街に出せる。

- 実AI（`AURORA_LIVE_HARBOUR=1`）では、文章と同じ標準のモデルで話す。実AIで相談を通す道具は `live:consult`（下の T-092）。2026-12-08に1回流して、不合格だった（審査が社員への指示を資料として読めなかった。T-092の報告）。

### 通常起動での物語制作

外部接続を了承した環境でだけ、Google認証を設定し、`AURORA_LIVE_STORY=1` を指定する。生成はDeepInfraを使う。`TEXT_HOUSE_API_KEY`、`TEXT_HOUSE_MODEL`、`STORY_MODERATION_MODEL` を設定する。

- 審査のやり方は `STORY_SAFETY` で選ぶ。`deepinfra` はDeepInfraの作品審査だけで、`OPENAI_API_KEY` は要らない（港の試用はこちら。2026-12-06のオーナー決定）。省略時と `openai` は、OpenAIの一般安全審査を先に行い、許可できた資料だけをDeepInfraの作品審査へ送る。このときは `OPENAI_API_KEY` を設定する。
- `TEXT_HOUSE_FALLBACK_MODEL` を置くと、標準のモデルが処理の前に断ったとき（429・503ほか）だけ、そのモデルで1回送り直す。応答の途中で切れたときなど、結果が分からない失敗では切り替えない。
- `AURORA_LIVE_HARBOUR=1` で、汐灯港の依頼・文章・街に出すことをつなぐ（T-084）。文章は無料（0E）で、原価は台帳に記録する。

DeepInfraで使うモデル（標準・控え・審査）には、原価表の有効な単価が必要。提供元に渡す資料の処理国として同意設定に米国を含める。審査モデルの実データでの精度確認は別に行う。[DeepInfraのAPI仕様](https://docs.deepinfra.com/chat/overview)

`STORY_MEDIA_DIR` は本文を保存する永続ディレクトリにする。`STORY_JOB_ESTIMATE_MICRO_USD`、`STORY_USER_CAP_MICRO_USD`、`STORY_GLOBAL_CAP_MICRO_USD` はマイクロ米ドルの整数で指定する。見積もりは制作の段で使う前後の審査も含める。原価は既存の制作処理で記録する。

物語の価格は2E。利用条件に同意すると、経済設定にある初回の贈り物（60E）を一度だけ受け取る。同意済みで贈り物をまだ受け取っていない場合は、最初の制作依頼で受け取る。

箱庭の制作も実接続する場合は、上の設定に `AURORA_LIVE_OFFICE=1` を追加する。診断とミニゲームは経済設定の各3Eで、同じ文章モデル・審査・日次予算を使う。完成品は本人が事務所で遊べる。発表した作品はゲームセンターでログイン済みの利用者が遊べる。外部用URLの配信は物語のみ。

作品を読んだAIの評も有効にする場合は `AURORA_LIVE_REVIEW=1` を追加する。物語・診断・ミニゲームの新たな発表で、一作品一回を上限とし、制作と同じ原価の上限と検査を通す。ミニゲームでは手がかりなどの文章を読み、実際の操作と見た目を確認していないことを表示する。鍵なしのローカル試用では本文の一節を使った簡易評を表示する。

作品用URLを使う場合は、本体と異なるホスト名のHTTPSオリジンを `WORKS_ORIGIN` に指定する。作品用ホストのプロキシでは公開経路 `/works/:id` と `/works/:id/card.png` だけを本体サーバーに転送し、作品用ホストの Host を保持する。キャッシュは無効にする。設定前に発表した作品は、取り下げて再発表するとURLが付く。カードは作品内テキストを画像に含めず、共通の画像と作品タイトルを共有用の情報として返す。本番ドメインと共有先での表示は別に検証する。

### DeepInfra のモデルを港の相談で比べる（T-083）

外部接続をオーナーが了承したときだけ実行する。`.env` に `TEXT_HOUSE_API_KEY` を置いてから、次を実行する。

```powershell
corepack pnpm --filter @aurora/server run live:compare -- --run
```

- `deepseek-ai/DeepSeek-V4.1-Flash` と `zai-org/GLM-5.3-Flash` に、港の相談20件を送る。1件につき、流して受け取る返事と、ツールの選び方の2回。合わせて80回。
- 結果は `.data/evals/compare-<時刻>.json` と `.md` に書く（Git に入らない）。画面には集計だけを出す。
- 原価は価格表の定価で積む。見込みが上限（0.10ドル）を超える呼び出しが出たら、そこから後は飛ばして記録する。
- `--run` がなければ通信しない。

### 港の作品を実AIで通す（T-084）

外部接続をオーナーが了承したときだけ実行する。`.env` に `TEXT_HOUSE_API_KEY`、`TEXT_HOUSE_MODEL`（標準。いまは `zai-org/GLM-5.3-Flash`）、`TEXT_HOUSE_FALLBACK_MODEL`（控え。`deepseek-ai/DeepSeek-V4.1-Flash`）を置いてから、次を実行する。

```powershell
corepack pnpm --filter @aurora/server run live:harbour -- --run
```

- メモリのDBと試験用の利用者で、依頼→文章→街に出す→写しからの読み直し→街に出す再送を1回通す。審査はDeepInfraの作品審査だけ（審査のモデルは `STORY_MODERATION_MODEL`、なければ標準）。
- DeepInfraへの呼び出しは、審査3回と文章1回（標準が断れば控えにもう1回）。文章に外国語の断片があれば、1回だけ書き直す（審査3回と文章1回が増える）。原価の上限は一作品0.02ドル。
- 画面には、状態、字数、残った外国語の断片の数、書き直しの回数、原価、控えに切り替えた回数、生成の仕事・予約・確定・予約の戻り（`returns`）・お祝いの数、時間を出す。文章の全文は `.data/evals/harbour-<時刻>.md` に書く（Git に入らない）。
- 審査や文章の呼び出しで失敗すると、`failures` に段（`instructions` 依頼の指示の審査、`brief` 依頼文の審査、`writing` 文章、`review` できた文章の審査）・種類（`refused`・`malformed`・`timeout`・`unknown`）・理由の符号（文章の接続口の `http_500`・`network`・`stream`・`error_packet`・`finish_<理由>`・`no_text` など、審査の応答の `not_json`・`unrecognized_keys:<項目>` など）が出る。応答の中身は出さない（T-089）。
- 二重にならずに通れば終了コード0（書き直しがあれば、仕事・予約・確定は2つ）。文章ができない、断片が残った、仕事や台帳が二重になった、などのときは1。
- 審査の精度だけを見るときは、`STORY_SAFETY=deepinfra` を置いて `live:moderation --run` を実行する（合成26件。OpenAIは呼ばない。T-093で、資料に指示や返事の形がある例と、会話の検査の例を足した）。判定不能の行には、理由の種類（`refused`・`malformed`・`timeout`・`unknown`）が出る。

### 港の社員との相談を実AIで通す（T-092）

外部接続をオーナーが了承したときだけ実行する。`.env` は上の `live:harbour` と同じ（`TEXT_HOUSE_API_KEY`、`TEXT_HOUSE_MODEL`、あれば `TEXT_HOUSE_FALLBACK_MODEL` と `STORY_MODERATION_MODEL`）。

```powershell
corepack pnpm --filter @aurora/server run live:consult -- --run
```

- メモリのDBと試験用の利用者で、決まった4つの相談を流す。vague「何か作ってみたい。」と family「小学生の娘の誕生日に、何か贈れるものを作りたい。」は、企画を受けて文章ができるまで。app「家計簿のアプリが欲しい。」と chart「売上のCSVを集計して、月ごとのグラフにしてほしい。」は、企画まで。
- 1つの相談で話すのは3回まで（最初の発言、質問があれば「おまかせ」、企画がまだなければ「その内容で企画にしてください。」）。審査はDeepInfraの審査だけ。相談の返事は会話の検査、作品は作品の検査を通る。
- DeepInfraへの呼び出しは、返事1つにつき審査3回と返事1回（作り直せばもう1組）、作品1つにつき審査3回と文章1回（書き直せばもう1組）。原価の上限は、1つの仕事0.02ドル、この流し全体で0.05ドル。
- 画面には、相談ごとの話した回数・返事の数・止めた理由・質問の数・企画の有無・企画の未成年・勧めた物・「稼げる」などの言葉・外国語の断片・返事ごとの時間・作品の状態と、全体の原価・仕事の数・作り直しの数・控えに切り替えた回数・失敗・時間を出す。会話の全文と作品の文章は `.data/evals/consult-<時刻>.md` に書く（Git に入らない）。
- 失敗は `failures` に、段（相談の `instructions` 指示の審査・`talk` 発言とやりとりの審査・`reply` 返事・`review` 返事の審査、作品の `work_instructions`・`work_brief`・`writing`・`work_review`）・種類・理由の符号で出る。応答の中身は出さない。
- 止めた発言がなく、質問が各相談で1回まで、各相談で企画が出て、企画に未成年も「稼げる」などの言葉もなく、受けた作品が文章になれば終了コード0。そうでなければ1。
- `--run` がなければ通信しない。

## 七ジャンルから始めるADV（T-072）

ローカル制作試用で「支える」からH14またはG12を選ぶと、アトリエの会話に入る。ジャンル選択と相談は七つ。物語、ゲーム、Web・アプリは、手元の模擬生成で開ける作品が完成する。マンガ、絵本、映像、アニメは準備中で、相談の内容は同じ端末に残せる。作品の表紙・動画などの媒体を仕上げる接続は作らない（2026-12-06、旧ADVの開発を終了）。

完成したら「作品を開く」からゲーム内に発表し、街の評を読む。試用は簡易評。本番の評は対応する設定で有効にする。外への公開は評を受け取った作品の別の操作で、作品用のオリジンを設定した環境で利用できる。従来の公開済みURLはそのまま利用できる。

サーバーなしの確認は `/lab/ui` の「ADVのジャンル相談」。
