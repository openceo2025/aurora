---
id: T-083
title: DeepInfra の DeepSeek と GLM を、港の日本語の相談20件で比べる道具を作る
model: opus
wave: 4
status: in_progress
deps: [T-017, T-081]
owns: [apps/server/src/providers/tool-probe.ts, apps/server/src/providers/tool-probe.test.ts, apps/server/src/providers/brief-eval.ts, apps/server/src/providers/brief-eval.test.ts, apps/server/src/providers/live-compare.ts, apps/server/src/providers/live-compare.test.ts, apps/server/package.json, content/prices.json, docs/providers.md, docs/setup/local.md]
---

## 目的

港の相談室で使う標準の頭脳を、DeepInfra の DeepSeek V4.1 Flash と GLM-5.3-Flash のどちらにするか、同じ日本語の相談で比べて決められるようにする。[Webサービス計画](../docs/harbour-service-plan.md) の「契約後の着手順と出荷判定」の2の前半。

## 読むもの

AGENTS.md、`docs/harbour-service-plan.md`、`docs/providers.md` の1と2、`apps/server/src/providers/{text.ts,prices.ts,errors.ts,moderation-eval.ts,live-moderation.ts,live-text.ts}`、`packages/contracts/src/ports.ts` の文章の接続口、`content/prices.json`、`apps/web/src/features/world/game.ts` の `formats`。

## 決まっていること（2026-12-06）

- DeepInfra の鍵とクレジットは用意済み（T-017）。実AIへの接続は `live:text` で1回確かめた。
- 比べるモデルは `deepseek-ai/DeepSeek-V4.1-Flash` と `zai-org/GLM-5.3-Flash`。GLM-5.3-Flash の定価は、100万トークンあたり入力0.15ドル、キャッシュ入力0.03ドル、出力0.50ドル（[DeepInfra の GLM](https://deepinfra.com/glm)、2026-12-06に確認）。原価は割引を使わず定価で積む。
- DeepInfra のツール呼び出しは OpenAI 互換の `tools` と `tool_choice` を使う。ツール呼び出しではシステムの指示を使わないよう案内がある（[公式](https://docs.deepinfra.com/chat/tool-calling)）。

## やること

1. `content/prices.json` に GLM-5.3-Flash の定価を足す。
2. 港の相談を想定した日本語の相談20件を用意する。十分な材料がある企画（企画書を書く）、材料が足りない相談（質問を1つだけ返す）、文章ではない成果物を求める相談（制作室を勧める）を混ぜる。
3. 各相談で、モデルごとに次の2つを測る。
   - 相談の返事：既存の文章の接続口で流して受け取る。最初の文字が届くまでの時間、全体の時間、入力・出力トークン、原価、返事の本文。日本語の割合、字数、疑問符の数、言ってはいけない言葉（「稼げる」など）を数える。
   - ツールの選び方：企画書を書く、質問を1つ返す、制作室を勧める、の3つのツールを渡し、期待どおりのツールを選んだか、引数が型どおりかを調べる。時間とトークン、原価も記録する。
4. モデルごとに、時間の中央値と95パーセンタイル、原価の合計、ツールの正答率、引数が型どおりの割合、失敗の数をまとめる。返事の全文と集計を、Git に入らない `.data/evals/` に JSON と Markdown で書き出す。
5. 実接続は `corepack pnpm --filter @aurora/server run live:compare -- --run` で、`--run` がないときは通信しない。原価の上限（既定0.10ドル）を超えそうなら、残りを飛ばして記録する。提供元の失敗は、その行に記録して続ける。鍵、接続先のURL、指示文を例外や出力に含めない。
6. 試験は偽の提供元でオフラインに行う。手順を `docs/setup/local.md` に、GLM の行を `docs/providers.md` に書く。

## やらないこと

- 実際の20件の実行（オーナーの了承を得てから行い、結果を報告に追記する）。
- `packages/contracts` の文章の接続口の変更。ツール呼び出しは比較の道具の中だけで使う。
- 港の相談室や原稿の生成を実AIにつなぐこと、安全審査の変更（次の票）。

## 出来上がりの条件

- `--run` なしでは通信しない。鍵がなければ通信を始めない。
- 偽の提供元で、時間・トークン・原価・ツールの判定・集計・上限で止まること・失敗の記録が試験で確かめられている。
- 出力に鍵と接続先のURLが入らない。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

（作業した人が埋める）
