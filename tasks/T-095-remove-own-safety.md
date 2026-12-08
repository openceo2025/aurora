---
id: T-095
title: 自前の安全の層を外し、内容の線引きをモデルに任せる
model: opus
wave: 5
status: in_progress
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

（作業した人が埋める：変えたファイル、確かめた結果、置いた仮定、見つけたこと、型の変更願い、外に出る操作の有無）
