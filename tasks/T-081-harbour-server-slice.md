---
id: T-081
title: 港の依頼・原稿・刊行を、模擬の提供元とローカルのDBでサーバーに通す
model: opus
wave: 4
status: done
deps: [T-078]
owns: [packages/contracts/src/harbour.ts, packages/contracts/src/harbour.test.ts, packages/contracts/src/commands.ts, packages/contracts/src/events.ts, packages/contracts/src/world.ts, packages/contracts/src/index.ts, apps/server/migrations/0140_harbour.sql, apps/server/src/harbour/**, apps/server/src/api/view.ts, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/local-preview.ts, docs/harbour-service-plan.md, docs/07-architecture.md, docs/setup/local.md]
---

## 目的

汐灯港の「依頼→原稿→書店」を、一人の試用アカウントでサーバーまで通す。[Webサービス計画](../docs/harbour-service-plan.md)の着手順1のうち、サーバー側の縦一本を作る。既存の偽の認証、命令の受付（`command_results`）、出来事、生成の関門と待ち行列（`generation_jobs`）、台帳、模擬の提供元にだけつなぐ。外部のAI、決済、本番には触れない。

## 読むもの

AGENTS.md、docs/harbour-service-plan.md、docs/07-architecture.md、docs/setup/local.md、T-078。
`apps/web/src/features/world/game.ts`（港の依頼・編集・刊行の規則）、`apps/server/src/{app.ts,api/game.ts,api/view.ts,commands/*,events/store.ts}`、`apps/server/src/{auth,ledger,jobs,gateway,providers}/`、`apps/server/src/projects/{index.ts,commands.ts,records.ts,story-runtime.ts,local-preview.ts,test.fixture.ts}`、`packages/contracts/src/{commands,events,world,ports,ledger}.ts`。

## 型の変更（この票で許可する）

- `packages/contracts/src/harbour.ts` を足し、`index.ts` から出す。`HarbourBookId`（UUID）、`HarbourCompanyId`（`studio`・`west`・`quay`・`hill`）、`HarbourFormat`（小冊子・謎解き・絵札）、`HarbourBookState`（`drafting`・`drafted`・`shelved`・`failed`）、`HarbourBookView`、`HarbourView`。
- `commands.ts` に `harbour.commission`（bookId・companyId・format・brief）、`harbour.edit`（bookId・title・body・answer）、`harbour.shelve`（bookId）を足す。三つは知らない項目を持つと通さない（コインや残高を画面から申告させない）。
- `events.ts` に `harbour.book_changed`（本の写し）を足す。
- `world.ts` の `WorldView` に、省略できる `harbour` を足す。既存の画面の写しは変わらない。

## やること

1. 移行 `0140_harbour.sql` で `harbour_books` を足す。主キーは（利用者、本）。
2. `apps/server/src/harbour/` に、記録の読み書き、三つの命令、原稿の依頼文と読み取り、ワーカー、ローカル用の模擬の書き手を置く。
   - **依頼**：本人の最初の会社（`studio`、汐風制作室）にだけ出せる。ほかの区画の会社は、会社の設立をサーバーにつなぐまで `not_found`。本のIDは画面が発行する。同じID・同じ内容の再送は、元の本を返して何も足さない。内容が違えば `invalid`。本と出来事を同じトランザクションで足す。
   - **原稿**：ワーカーが生成の関門に、冪等キー `harbour:<本>:draft` で1回だけ登録する。予約は0E、原価は台帳に記録し、日次の原価上限に従う。結果を受けたら、本の状態と出来事を同じトランザクションで変える。生成が失敗したら `failed`。
   - **編集**：`drafted` の本だけ。題名1〜42字、本文1〜1600字、答え80字まで（港の画面と同じ）。
   - **刊行**：`drafted` の本を `shelved` にし、刊行祝い120コインを台帳（`milestone`）に冪等キー `harbour:<本>:shelve` で足す。謎解きは答えが要る。状態・台帳・出来事は同じトランザクション。刊行済みの本への再送は、何も足さず成功を返す。
   - **写し**：`/api/view` の `harbour` に、本人の本だけを新しい順に出す。
3. `buildStoryRuntime` に港を入れる口を作り、`AURORA_LOCAL_STORY=1` の試用だけで有効にする。模擬の書き手が、依頼文から決まった原稿を返す。本番の物語の設定（`AURORA_LIVE_STORY`）には、港をつながない。
4. 試験（`apps/server/src/harbour/*.test.ts`、PGliteのメモリ）：
   - 一人分の流れ：HTTPで依頼→原稿→編集→刊行し、写し・出来事・台帳がそろう。
   - 2アカウント：互いの本・出来事・生成の仕事が見えない。他人の本の編集・刊行は `not_found`。同じ本のIDを使っても、別々の本になる。
   - 再送と再読み込み：同じ命令の再送、命令IDを替えた同じ依頼の再送、写しの読み直し、ワーカーの重複・再起動で、本・生成の仕事・台帳の記録・コインが二重にならない。
   - 同じトランザクション：出来事の追記が失敗したら、本の作成・原稿の反映・刊行と刊行祝いが、どれも残らない。
   - ブラウザのコイン：コインや残高を持つ命令は通らない。サーバーの残高は、サーバーが付けた刊行祝いだけになる。
   - 生成の失敗：本が `failed` になり、予約が戻る。
   - 型：`packages/contracts` に、三つの命令と出来事の検査の試験を足す。
5. 文書：`docs/harbour-service-plan.md`（着手順1の進み具合）、`docs/07-architecture.md`（表）、`docs/setup/local.md`（ローカルでHTTPから試す手順）。

## やらないこと

- 港の画面の変更（接続前後の表示、IndexedDBの航海記録とサーバーの本の切り分け）。次の票に分ける。
- 会社の設立、道具、資料棚、改訂、社員の設定をサーバーに移すこと。
- ブラウザ内のコインや航海記録を、サーバーへ移す・取り込むこと。
- 実AI（DeepInfra ほか）の呼び出し、Google認証の設定、決済、VPS・本番DB、Sites更新、GitHubへの押し出し。
- 既存の `projects`・`works` の表と品目の流れを、港のために変えること。

## 出来上がりの条件

- 偽の認証とPGliteで、一人のアカウントが依頼・原稿・編集・刊行をHTTPで通せる。
- 2アカウントで、本・出来事・生成の仕事・残高が交差しない。
- 再送・再読み込み・ワーカーの重複で、生成の仕事・本・刊行・台帳が二重にならない。
- 状態の更新と出来事の追加が、同じトランザクションで確定する（失敗すれば両方残らない）。
- ブラウザ内のコインはサーバーの残高に入らない。
- `gate` と港のPlaywright が通る。

## 確かめ方

```powershell
corepack pnpm run gate
corepack pnpm --filter '@aurora/server' exec vitest run src/harbour
corepack pnpm --filter '@aurora/web' exec playwright test -c src/features/world/playwright.config.ts
```

## 報告

- **型**（票で許可した変更）：`packages/contracts/src/harbour.ts` を足した（本の番号・会社・形式・状態・本の写し・港の写し）。`commands.ts` に `harbour.commission`・`harbour.edit`・`harbour.shelve`（知らない項目を断る strict）、`events.ts` に `harbour.book_changed`、`world.ts` の `WorldView` に省略できる `harbour` を足した。試験は `harbour.test.ts`（5件）。
- **サーバー**：移行 `0140_harbour.sql`（`harbour_books`、主キーは利用者と本）。`apps/server/src/harbour/` に記録（`records.ts`）、三つの命令（`commands.ts`）、原稿の依頼と読み取り（`draft.ts`）、ワーカー（`index.ts` の `createHarbour`）、模擬の書き手（`local-writer.ts`）、説明（`README.md`）を置いた。`api/view.ts` は写しの `harbour` を通す。`story-runtime.ts` に `harbour` の口を足し、`local-preview.ts`（`AURORA_LOCAL_STORY=1`）だけで有効にした。本番の物語の設定には港をつないでいない。
- **流れ**：依頼は本と出来事を命令の受付のトランザクションで足す。ワーカーが関門に冪等キー `harbour:<本>:draft` で1回だけ登録し（予約0E、原価は台帳に記録）、結果を本と出来事に同じトランザクションで写す。刊行は本の状態、刊行祝い120コイン（`milestone`、冪等キー `harbour:<本>:shelve`）、出来事を同じトランザクションで確定する。
- **試験**：`apps/server/src/harbour/harbour.test.ts` 7件と `draft.test.ts` 3件。一人分の流れ（HTTPで依頼→原稿→編集→刊行、出来事の順、0Eの予約と原価の記録）。2アカウント（互いの本・出来事・生成の仕事・残高が見えない、他人の本の編集と刊行は404、同じ本の番号でも別の本）。再送（同じ命令、命令の番号を替えた同じ依頼、中身の違う依頼は400、写しの読み直し、同時に動く2つのワーカーと再起動、刊行の再送）で、本・生成の仕事・予約と確定・コイン・刊行の出来事が1つずつ。同じトランザクション（試験用のトリガーで出来事の追記を落とすと、依頼・原稿の反映・刊行と刊行祝いのどれも残らず、追記が通れば続きから確定する）。ブラウザのコイン（コインや航海記録を書いた命令は400、取り込みの入口はなく、残高はサーバーの刊行祝いだけ）。未同意の利用者と制作室以外の会社は断る。生成の失敗で `failed` になり、予約が戻り、刊行できない。
- **確かめた結果**：港のPlaywrightはPC・スマホ幅で22件すべて通過（画面は変えていない）。ローカルの試用サーバー（`AURORA_LOCAL_STORY=1`、ポート4391）をNodeの `fetch` で叩き、依頼→約1秒で原稿→刊行で120コイン、刊行の再送で増えない、コインを書いた刊行は400、別の利用者からは見えず未同意で403、を確かめた。`gate` は、書式・型・lint・道具の試験・データ・ビルド・空白と、`apps/server` の `crash.test.ts`・`restart.test.ts` 以外の試験（サーバー132件、Web 107件、contracts 152件ほか）が通った。その2件は下の「見つけたこと」のとおり、手元の負荷で main でも落ちる。取り込みの `gate` の結果は、この下に書き足す。
- **仮定**：港の本は既存の `projects`・`works` に入れず、別の表に置いた。既存の制作記録は拠点（推し・社長）・品目・つくり手を前提にしており、港の会社と社員に合わない。生成の関門・待ち行列・ワーカーの回し方は共有し、試用の実行環境では `projects.generation` を使う。`users` への外部キーは、`projects`・`works` と同じく付けなかった（認証の試験 `entry.test.ts` が利用者の表を切り詰めるため）。そのため票の当初の「利用者の削除で消える」は取り下げた。サーバーの会社は最初の制作室だけとした。原稿の生成は無料（0E予約、原価は記録）とし、刊行祝いは港の画面と同じ120コインで、既存のコインの種類 `milestone` を使った。刊行済みの本の改訂は、資料棚をサーバーにつなぐまで断る。原稿の字数は、データベースに合わせて文字（コードポイント）で切る。
- **見つけたこと**：`apps/server/src/gateway/crash.test.ts` と `apps/server/src/projects/restart.test.ts`（子プロセスを使う試験）は、この機械にほかのセッションの録画やViteが動いている間、一括実行で10秒などの期限を超えて落ちる。同じ時間帯の main でも2回中2回（2件と1件）落ちた。単独では通る。直していない（期限の延長か、子プロセスの試験を直列にする票が要る）。Git Bash の `curl -d` で日本語を送ると、文字コードが変わって `invalid` になる（Nodeの `fetch` では通る）。ほかのセッションが `T-082`（ほかの4人の横歩き）を同時に進めている。触る場所は重ならない。
- **残り**：港の画面からサーバーの本を使うこと（接続前後の表示、端末の航海記録との切り分け、`harbour.book_changed` の反映）。会社の設立・道具・資料棚・改訂のサーバー化。Google認証での通し。実AIでの原稿（DeepInfraの了承後）。
- **外に出る操作**：なし。外部のAPIや実AI、Sites、GitHub、本番・VPS・決済には触れていない。
