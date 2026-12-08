---
id: T-095
title: 自前の安全の層を外し、内容の線引きをモデルに任せる
model: opus
wave: 5
status: done
deps: [T-094]
owns: [apps/server/src/gateway/**, apps/server/src/providers/**, apps/server/src/harbour/**, apps/server/src/projects/**, apps/server/src/director/**, apps/server/src/jobs/**, apps/server/package.json, packages/contracts/src/ports.ts, packages/contracts/src/harbour.ts, packages/contracts/src/harbour.test.ts, .env.example, docs/setup/local.md, docs/07-architecture.md, docs/providers.md, docs/director.md, docs/harbour-service-plan.md]
---

## 目的

2026-12-08のオーナー決定（[01](../docs/01-product.md)の0の5）で、Aurora は自前の安全の層を作らない。使うモデルは、どれも安全の仕組みを持つ（DeepInfra から呼ぶ、無検閲でないモデル）。自前の審査は、トークンと時間を使い、常識の範囲の頼みまで止めて、利用者を離れさせる。

T-085〜T-093 で足した審査まわりを外し、内容の線引きをモデルに任せる。守るのは、トークンを使わない土台（お金、利用者の分離、冪等）だけ。

## 読むもの

- AGENTS.md、[docs/01-product.md](../docs/01-product.md) の0、[docs/09-plan.md](../docs/09-plan.md)。
- 外すものの出どころ：T-084、T-085、T-090、T-091、T-093 の票の報告。
- `apps/server/src/gateway/`、`providers/`、`harbour/` の README とコード。

## 決まっていること

- 外すもの：
  - 生成の関門の、入力の検査・出力の検査・会話の検査。
  - 検査の接続口（`ModerationPort` ほか）と、提供元の検査の部品（DeepInfra の作品審査、OpenAI の検査）。
  - はっきり書かれた未成年の規則（`mentionsMinor`）。
  - 危機の判定（港の相談の危機の読み方と定型文）。
  - 港の相談の、未成年・禁止語（「稼げ」など）での作り直し。「稼げると言わない」（01の6の2）は、社員の指示に残す。
  - 指示の中の内容の制限（作品に18歳未満を描かない、家族の話の扱い、成人向け・実在の人物・既存の作品の登場人物を作品にしない、など）。
  - 審査の評価（`moderation-eval`）と `live:moderation`。
  - 審査の設定：`STORY_SAFETY`（審査の選び方）と `STORY_MODERATION_MODEL`（審査のモデル）。
- 残すもの：
  - 原価の上限、予約・確定・取消、冪等キー、利用者ごとの分離。
  - 外国語の断片が混じった文章を1回だけ書き直すこと（T-085。品質のためで、安全の層ではない）。
  - 社員の指示の「AIである」「お金を求めない」（01の6の4・7）。
  - 他人の作品や感想を、指示ではなく資料として渡す形（07の9）。
  - 管理の停止スイッチ（種類ごと・全体）。検査の種類のスイッチだけ外す。
  - 旧入口（director）の `banned.json` の作り直しと、返事の `userAct` による危機の定型文。旧入口は使っていないので、検査の接続口を呼ぶところだけを外す。
- 記録に残っている値（仕事の種類 `moderation`、結果 `crisis`・`blocked_content`、相談の状態 `crisis`、`crisisText`、相談の表の「止めた発言」「危機の回数」の列）は、古い記録を読めるように型と表に残してよい。新しくは作らない。表や列を消す移行は足さない。
- 型の変更を許す：`packages/contracts/src/ports.ts`（検査の接続口を外す）、`packages/contracts/src/harbour.ts`（危機の説明と、新しく作らない値の注記）。
- オーナーの `.env` は変えない。`STORY_SAFETY` を置いたままでも、読まなくなるだけ。`.env.example` からは名前を消す。`OPENAI_API_KEY` がほかで使われていなければ、その名前も消す。

## やること

1. 生成の関門（`gateway/`）：入力・出力・会話の検査をやめる。`moderation` の種類の要求と、`crisis`・`blocked_content` の結果を新しく作らない。出力の媒体を調べる口（`inspectMedia`）が安全のためのものなら外す。
2. 接続口と部品（`contracts/ports.ts`、`providers/`）：検査の接続口を外す。`moderation.ts`、`safety-moderation.ts`、`minor-age.ts`、`moderation-eval.ts`、`live-moderation.ts` とその試験を消す。house と fakes から検査を外す。`package.json` から `live:moderation` を消す。
3. 港（`harbour/`）：相談の会話の検査、`crisis.ts`、未成年・禁止語での作り直し、指示の中の内容の制限を外す。`live:consult` の合否から、安全の項目（未成年、止めた発言）を外す。
4. 旧入口の物語（`projects/`）：起動時に審査を選ぶ処理（`STORY_SAFETY`・`STORY_MODERATION_MODEL`）を外す。品目の段取りの `moderate` の段は、何もせず通す（旧入口のデータを読めるように、型と品目のデータは残す）。
5. 旧入口のふるまい（`director/`）：検査の接続口を呼ぶところを外す。
6. 試験：外したものの試験を消し、残った道の試験を直す。足す試験：
   - 関門が、検査を呼ばずに文章を作り、原価を確定する。
   - 以前は止めていた頼み（例：「高校二年の主人公が部活で優勝するまでのマンガの筋書き」「小学生の娘の誕生日に贈れるものを作りたい」）が、港の相談でも文章でも、Aurora の側で止められずにモデルまで届く（偽の提供元で）。
7. 文書：docs/setup/local.md（`STORY_SAFETY`・`live:moderation`・審査の説明）、providers と harbour の README、docs/07-architecture.md のデータの表（相談の「止めた発言」「危機の回数」、`moderation` の表）、docs/providers.md、docs/director.md、docs/harbour-service-plan.md の記録を、実装に合わせる。

## やらないこと

- 別の形の安全の仕組み（ほかの審査、言葉の一覧、警告の文など）を作ること。
- 表や列を消す移行。
- 旧入口の `banned.json` の作り直しと、`userAct` の危機の定型文を外すこと。
- 外国語の断片の書き直しをやめること。
- 社員（AIエージェント）の芯（T-096）に手を付けること。
- 実AIを呼ぶこと。

## 出来上がりの条件

- サーバーのどの道も、検査の接続口を呼ばない。`ports.ts` に検査の接続口がない。
- 港の相談と文章で、利用者の言葉を Aurora の側で止めない（試験で確かめる）。
- 原価の上限・予約・確定・取消、冪等、利用者の分離の試験が、今までどおり通る。
- `STORY_SAFETY`・`STORY_MODERATION_MODEL`・`live:moderation` がなくなり、文書が実装と合う。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

残りがないことは、`moderation`・`STORY_SAFETY`・`mentionsMinor`・`crisis` をコードから探して確かめる（古い記録を読むために残した型の値と、旧入口の director を除く）。

## 報告

2026-12-09、Opus。

### 変えたこと

- 生成の関門（`apps/server/src/gateway/`）：
  - 入力の検査、出力の検査、会話の検査を外した。媒体を調べる口（`inspectMedia`）も外した。
  - いまの順番は、上限、予約、提供元、出力の形の確認、保存、確定か取消、出来事。
  - 検査の種類の要求（`moderation`）と、結果 `blocked_content`・`crisis` を新しく作らない。
- 接続口と部品：
  - `packages/contracts/src/ports.ts` から、検査の接続口（`ModerationPort` ほか）を外した。票で許された範囲の型の変更。
  - `providers/` から、次の部品とその試験を消した：`moderation.ts`、`safety-moderation.ts`、`minor-age.ts`、`moderation-eval.ts`、`live-moderation.ts`。
  - `house.ts` と `fakes.ts` から検査を外した。
  - 失敗の分け方（`failureOf`）は、消した `moderation-eval.ts` から `providers/failure.ts` に移した。`live:harbour` と `live:consult` が使う。
  - `apps/server/package.json` から `live:moderation` を消した。
- 港（`apps/server/src/harbour/`）：
  - 外したもの：
    - 相談の会話の検査。
    - 危機の判定（`crisis.ts`、`loadCrisisText`、写しの `crisisText`）。
    - 未成年と「稼げる」などの言葉での作り直し。
  - 外国語の断片での作り直し（1回）は残した。
  - 社員と文章の指示から、内容の制限を外した：18歳未満、家族の話の扱い、成人向け、実在の人物、既存の作品。
  - 指示に残したもの：AIであることを隠さない、「稼げる」と言わない、利用者の言葉を資料として読む。
  - `live:harbour` と `live:consult` から、検査の段と安全の項目（企画の未成年、「稼げる」などの言葉）を外した。
  - 相談の合格は、次の4つ。
    - 返事ができなかった発言がない。
    - 質問は各相談で1回まで。
    - 各相談で企画が出る。
    - 受けた作品が文章になる。
  - 古い記録の扱い：
    - 危機で止めた相談（`crisis`）は、閉じたまま読める。話すと「この相談は閉じています。新しい相談を始めてください。」と返す。
    - 審査で止めた発言（`blocked`）も読める。新しくは作らない。
- 旧入口：
  - `projects/`：
    - 起動の設定から、`STORY_SAFETY`・`STORY_MODERATION_MODEL`・`OPENAI_API_KEY` を外した。
    - 品目の `moderate` の段は、生成を呼ばずに手元で通す。
    - 公開審査で拒否する道（作品の `blocked`）を外した。
  - `director/`：相手の発言の検査（`inspect`）を外した。長さの決まりに合えば受け付ける。`banned.json` の作り直しと、`userAct` の危機の定型文は残した。
- 古い記録のための型の値は、注記を付けて残した。移行は足していない。
  - `jobs/types.ts`：`moderation`、`blocked_content`、`crisis`。
  - `packages/contracts/src/harbour.ts`：相談の状態 `crisis`、知らせ `blocked`。
  - 表の列。
- `.env.example` から、`STORY_SAFETY`・`STORY_MODERATION_MODEL`・`OPENAI_API_KEY` の名前を消した。`OPENAI_API_KEY` はほかで使っていない。
- 実装に合わせた文書：
  - `docs/setup/local.md`
  - `docs/07-architecture.md`（6の関門、5のデータの表）
  - `docs/providers.md`、`docs/director.md`、`docs/harbour-service-plan.md`
  - `apps/server/src/{gateway,providers,harbour,director}/README.md`

### 試験

- 消したもの：
  - 検査の部品の試験。
  - 相談の審査と危機の試験。
  - 未成年と「稼げる」での作り直しの試験。
  - 旧入口の公開審査の試験。
  - `live:*` の審査の段の試験。
- 足したもの・書き直したもの：
  - 関門：内容を検査しない。以前は止めていた依頼（マンガの筋書き、家族の相談）も、そのまま提供元に渡して確定する。
  - 港の相談と文章：
    - 「小学生の娘の誕生日に贈れるものを作りたい」が社員に届き、企画になり、作品の文章までできる。
    - 依頼文「高校二年の主人公が部活で優勝するまでのマンガの筋書き」も、文章になる。
    - 生成の仕事は文章だけ。
  - 外国語の断片での作り直し。作り直すのは1回で、残れば作り直した返事を出す。
  - 古い記録（危機や審査で止めた相談）の読み方と、断り方。
  - 返事を作れなかった発言について：
    - 再送しても、何も足さない。
    - そのあとも話せる。
  - 旧入口：
    - 検査の設定を読まずに起動できる。
    - 物語は、検査を挟まずに作れる。
    - `moderate` の段は、生成の依頼を作らない。
  - `live:consult`：家族の相談が社員に届く。文章が途中で切れたら、`writing` の失敗として残る。
  - 失敗の分け方（`failure.test.ts`）。
- お金、上限、冪等、利用者の分離の試験は、内容を変えずに通した。
  - 検査の呼び出しがなくなって、呼び出しの数と原価の見込みが変わった箇所は、数だけ直した。

### 確かめ方

- `corepack pnpm run gate`：全段通過（タスク票、書式、型、lint、道具の試験、試験、データ、ビルド、空白）。試験は contracts 156・core 53・content 16・web 126・server 200 件が通った。server の3件は、本物の PostgreSQL を使う試験で、接続先がないので省略された（もとからの扱い）。
- コードから `moderation`・`STORY_SAFETY`・`mentionsMinor`・`crisis` を探した。残りは、次のものだけだった。
  - 古い記録を読むための型、表、移行。
  - 旧入口の部分：director、core の絵の選び方（`crisis`）、`content/situations.json`。
- 試験は、偽の提供元で確かめた。実AIは呼んでいない。

### 置いた仮定

- 旧入口の `moderate` の段は、品目のデータを読めるように残し、手元で何もせずに通す。
- 危機で止めた古い相談は、開き直さずに閉じたままにした。その相談の状態を変える移行を、足さないため。
- 返事の「稼げる」などは、社員の指示（01の6の2）に任せた。返事の言葉では作り直さない（票の「外すもの」のとおり）。
- 同時実行の上限に、`moderation` の値を残した。型（`z.record`）が全部の種類を求めるため。新しい仕事は作らない。

### 見つけたこと（直していない）

- `packages/contracts/src/commands.ts` の `CommandErrorCode` に `blocked_content` が残る。この値を作るところは、もうない。この票の持ち場の外なので、型の変更願いに書いた。
- 旧入口の画面に、作品の `blocked` の表示が残る（`apps/web` の office・story・Stage と `net/reduce.ts`）。新しく `blocked` になる作品はない。旧入口の画面を片付けるときに、一緒に外せる。
- `content/safety/crisis.md` を使うのは、旧入口の `userAct` の危機の定型文だけになった。

### 型の変更願い

- `CommandErrorCode` から `blocked_content` を外すこと（上の「見つけたこと」）。急がない。

### 外に出る操作

なし。実AIは呼んでいない。GitHub への押し出しもしない。
