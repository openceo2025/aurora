---
id: T-083
title: DeepInfra の DeepSeek と GLM を、港の日本語の相談20件で比べる道具を作る
model: opus
wave: 4
status: done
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

- 価格表 `content/prices.json` に `zai-org/GLM-5.3-Flash` の定価（100万トークンあたり入力0.15、キャッシュ入力0.03、出力0.50ドル）を足した。DeepSeek の行は変えていない（キャッシュ入力の単価を持たないので、キャッシュ分も入力の定価で積む。原価を少なく見積もることはない）。
- `apps/server/src/providers/tool-probe.ts`：比べる道具だけで使う、OpenAI 互換のツール呼び出し（流さずに受け取る）。DeepInfra の案内に合わせ、システムの指示を使わず、指示は利用者の発言に入れる。429と、それ以外の受付拒否を分ける。例外に鍵・接続先・指示・応答本文を入れない。製品の文章の接続口（`packages/contracts`）は変えていない。
- `apps/server/src/providers/brief-eval.ts`：港の相談20件（企画書を書ける10件、質問を1つ返す5件、制作室を勧める5件）と、3つのツール（`write_plan`・`ask_question`・`open_workshop`）。ツールの引数の型は zod で書き、JSON Schema はそこから作る。企画書の形式は港の `小冊子・謎解き・絵札`。モデルごとに、返事は最初の文字と全体の時間、トークン、定価の原価、字数、日本語の割合、疑問符の数、禁止語（稼げ・儲か・必ず売れ）を、ツールは選んだものと引数の正否を記録する。中央値と95パーセンタイル、正答数、原価の合計、失敗と飛ばした数をまとめ、Markdown の報告にする。
- `apps/server/src/providers/live-compare.ts` と `live:compare` の命令：`--run` があるときだけ、DeepInfra の2モデルに20件を送る（1件2回、計80回）。結果は Git に入らない `.data/evals/compare-<時刻>.json` と `.md` に書き、画面には集計だけを出す。原価の上限は0.10ドル。1回ぶんの見込み（入力2,000トークンと出力の上限）が上限を超える呼び出しが出たら、そこから後は飛ばして記録する。
- 試験（偽の提供元・オフライン）：`tool-probe.test.ts` 4件、`brief-eval.test.ts` 4件、`live-compare.test.ts` 2件。送る中身（ツール、`tool_choice`、利用者の発言だけ）、読めない引数、拒否と障害の分け方、時間・原価・ツールの正否・集計、失敗を記録して続けること、上限で止まること、鍵がなければ通信しないこと、出力に鍵と接続先が入らないことを確かめた。`--run` なしで実行すると、通信せずに止まることも手で確かめた。
- `corepack pnpm run gate` が通過（サーバー144件、Web 107件、contracts 152件ほか）。
- 手順を `docs/setup/local.md` に、GLM の定価と確認日を `docs/providers.md` に書いた。
- 仮定：比べるのは返事の流れ方とツールの選び方で、返事の良し悪しはオーナーが報告の全文を読んで決める。返事の温度は0.7、ツールは0.2。出力の上限は返事800、ツール600トークン。思考に使うトークンも出力に数えて原価に入る。
- 見つけたこと：DeepInfra のツール呼び出しの案内には、対応するモデルの一覧がない。DeepSeek V4.1 Flash にはモデルのページに「Function」の印があるが、GLM-5.3-Flash が対応するかは、実際に流すまで分からない。DeepSeek V4.1 Flash のキャッシュ入力の定価は、モデルのページで0.006、料金の一覧で0.0042と食い違う。
- 実際の20件の実行（2026-12-07 06:21、日本時間。オーナーの了承を得て1回）：80回とも失敗なし、飛ばした呼び出しなし。原価は合わせて0.012059ドル（DeepSeek 0.007539、GLM 0.004520。定価で計算）。結果の全文は手元の `.data/evals/compare-2026-12-06T21-21-38-997Z.md`（Git に入らない）。
  - 速さ（返事を流して受け取る）：最初の文字の中央値と95パーセンタイルは、DeepSeek 621 / 866ミリ秒、GLM 741 / 940ミリ秒。全体は DeepSeek 1.33 / 2.06秒、GLM 1.94 / 3.26秒。
  - ツール：DeepSeek は20件とも期待どおり。GLM は19件で、「地図を一枚つける」謎解き（tide-riddle）で制作室を選んだ。引数は両方とも20件すべて型どおり。GLM-5.3-Flash もツール呼び出しに対応していた。
  - 返事：日本語の割合が低い返事と、禁止語はどちらも0件。平均の字数は DeepSeek 167字、GLM 204字。GLM は2件で300字を超え、太字の記号（`**`）を使う返事が多い。DeepSeek は企画書を書ける10件のうち6件で、企画を示さずに質問だけを返した（GLM は3件）。疑問符が2つ以上の返事は DeepSeek 3件、GLM 0件。質問するときは、両方ともおすすめと「おまかせ」を添えていた。
  - 外に出る操作：DeepInfra への80回の呼び出しだけ。
- オーナーの決定（2026-12-07）：標準の頭脳は GLM-5.3-Flash、控えは DeepSeek V4.1 Flash（同じ DeepInfra）。`docs/providers.md`、`docs/providers/values.md`、`docs/harbour-service-plan.md` に書いた。`content/agencies.json` の標準の経路（いまは DeepSeek）は、港の相談と原稿を実AIにつなぐ票で替える。
