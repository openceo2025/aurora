---
id: T-121
title: 手元の試用で、実AIの社員にスマホから頼めるようにする
model: opus
wave: 7
status: in_progress
deps: [T-103]
owns: [package.json, tools/dev.mjs, .env.example, README.md, apps/server/src/main.ts, apps/server/src/projects/local-preview.ts, apps/server/src/projects/local-live.ts, apps/server/src/projects/local-live.test.ts, apps/server/src/projects/story-startup.ts, apps/server/src/projects/story-startup.test.ts, apps/server/src/staff/local-model.ts, apps/server/src/staff/README.md, docs/setup/local.md]
---

## 目的

**利用者がスマホでできるようになること：** オーナーが、自分のスマホから実AIの社員に頼み、できたゲームやアプリで遊び、直してもらえる。

段1の終わりの確かめ（[09](../docs/09-plan.md)の2「実AIの社員で、オーナーがスマホから頼んで遊ぶ」）に要る。いまの作りでは、この確かめができない。

- 実AIの社員は、通常の起動（`AURORA_LIVE_STORY=1`）でだけ働き、Google ログインが前提（`apps/server/src/projects/story-startup.ts`）。
- Google は、ログインの戻り先に `http://` のアドレスと数字のIPアドレスを認めない（PCの中の localhost だけが例外。[Google の決まり](https://developers.google.com/identity/protocols/oauth2/web-server)）。同じ Wi-Fi のスマホ（`http://192.168.…`）からは、ログインできない。
- 本番のURLとログインは段5。それまでの段の終わりの確かめも、この票の形で行う。

## 読むもの

- AGENTS.md（とくに6）、[docs/setup/local.md](../docs/setup/local.md) の「スマホから開く」「ログインしてサーバーの港で社員に頼む（T-098）」「社員（AIエージェント）を実AIで通す（T-097）」。
- `apps/server/src/main.ts`、`apps/server/src/projects/local-preview.ts`・`story-startup.ts`、`apps/server/src/providers/house.ts`、`apps/server/src/staff/local-model.ts`・`live-agent.ts`、`tools/dev.mjs`。

## 決まっていること

### 起こし方

- 1つの命令で起こす。
  - `corepack pnpm run try`：模擬の社員。外部のAIを呼ばない。
  - `corepack pnpm run try:live`：実AIの社員。
  - どちらも今の `dev:lan` と同じで、画面だけを同じ Wi-Fi に出し、サーバーは 127.0.0.1 のまま。今までの `AURORA_LOCAL_STORY=1` と `dev`・`dev:lan` も、そのまま使える。
- 切り替えは、その起動だけに渡す。ターミナルや `.env` に残った設定で、模擬のつもりの起動が実AIを呼ぶことがないようにする（`try` は、実AIを切る値をはっきり渡す）。試用に要る設定（偽の認証、開発用、127.0.0.1）も、`.env` の値より優先して渡す。
- ターミナルに、スマホで開くURL（`http://<PCのアドレス>:5273/home`）を出す。実AIのときは、モデルの名前、1日の上限、同じ Wi-Fi の人もその上限の中で頼めることも出す。鍵は出さない。

### 実AIになるもの

- 社員の返事だけ。ほかの文章や絵は、模擬のまま。
- モデルは `.env` の標準（`TEXT_HOUSE_MODEL`）と、あれば控え（`TEXT_HOUSE_FALLBACK_MODEL`）。足りない設定があれば、名前だけを出して止まる。
- 港の記録と作品は、模擬の試用と同じ場所（`apps/server/.data/local-story`）。開いた会社のまま、実AIの社員に頼める。

### お金の上限

- 1日（日本時間）0.5ドル（約75円）まで。全員の合計で数える。偽のログインなので、同じ Wi-Fi の人は誰でも頼める。その分も含めて守る。
- 1回の呼び出しの見込みは0.01ドル。1回の頼みの上限（12回、0.05ドル）は、今のまま。
- 起こし直しても、同じ日なら続きから数える（台帳で数える、今の仕組みを使う）。
- 届いたら、話す画面に「今日の分はここまでです。明日また頼んでください。」と出る（今ある文）。

## やること

1. 起こし方（`package.json`、`tools/dev.mjs`）。
2. サーバーの切り替え（`main.ts`、`local-preview.ts`。要れば `local-live.ts`）。
3. 試験（偽の DeepInfra の応答を差し込む。外へ通信しない）：
   - 実AIの試用で、社員の頼みが実AIの口へ行き、ファイルができて、報告が届く。原価が台帳に入る。
   - 1日の上限に届くと、次の呼び出しをしない。ほかの利用者が使った分も数える。
   - 切り替えがなければ、社員は模擬で、通信しない。
   - 設定が足りなければ、名前だけを出して止まる。鍵が、出力と記録に出ない。
   - 本番の設定では使えない。
4. ブラウザで確かめる（スマホと同じ条件。偽の DeepInfra の応答で、使い捨ての起動でよい）：ゲームを頼む → 動かして確かめる → 開いて遊ぶ → 直してもらう。上限に届いたときの文が出る。
5. 文書：`docs/setup/local.md`（オーナーがスマホで試す手順を、短く）、`.env.example`、README。

## やらないこと

- 実AIの呼び出し。この票のあと、オーナーの了承をもらって、取りまとめ役が通す。
- Google ログインの変更、HTTPS、外のネットワークからのアクセス。絵や音の実接続。
- 社員への指示、働き方、上限に当たったときの画面の作り直し。

## 出来上がりの条件

- `corepack pnpm run try:live` の1つで起きる。偽の応答で、スマホと同じ条件の Chrome から、頼む → 遊ぶ → 直してもらうが通る。
- 1日の上限が効く。`corepack pnpm run try` は、`.env` とターミナルに何が残っていても、外部のAIを呼ばない。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
