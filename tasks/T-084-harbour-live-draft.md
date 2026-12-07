---
id: T-084
title: 港の原稿を DeepInfra の GLM で書く（控えは DeepSeek、審査は DeepInfra だけ）
model: opus
wave: 4
status: done
deps: [T-081, T-083]
owns: [apps/server/src/providers/fallback.ts, apps/server/src/providers/fallback.test.ts, apps/server/src/providers/house.ts, apps/server/src/providers/text.ts, apps/server/src/providers/providers.test.ts, apps/server/src/providers/live-moderation.ts, apps/server/src/providers/live-moderation.test.ts, apps/server/src/providers/README.md, apps/server/src/projects/story-startup.ts, apps/server/src/projects/story-startup.test.ts, apps/server/src/projects/story-runtime.ts, apps/server/src/gateway/crash.test.ts, apps/server/src/projects/restart.test.ts, apps/server/src/harbour/**, apps/server/package.json, content/agencies.json, .env.example, docs/setup/local.md, docs/harbour-service-plan.md, docs/providers.md]
---

## 目的

汐灯港の原稿を、模擬の書き手ではなく DeepInfra の実AIで書けるようにする。標準は GLM-5.3-Flash、控えは DeepSeek V4.1 Flash（2026-12-07のオーナー決定）。安全審査は OpenAI を使わず、DeepInfra の作品審査だけで行う（2026-12-06のオーナー決定）。回線が切れても、提供元が止まっても、仕事・原価・コインが二重にならない。[Webサービス計画](../docs/harbour-service-plan.md) の「契約後の着手順と出荷判定」の2の後半。

## 読むもの

AGENTS.md、`docs/harbour-service-plan.md`、`docs/providers.md` の1と2、T-081、T-083 の報告。
`apps/server/src/harbour/*`、`apps/server/src/gateway/{index.ts,provider-call.ts,requests.ts}`、`apps/server/src/providers/{text.ts,errors.ts,moderation.ts,safety-moderation.ts,moderation-eval.ts,live-moderation.ts,live-text.ts,fakes.ts}`、`apps/server/src/projects/{story-startup.ts,story-runtime.ts,local-preview.ts}`、`content/prices.json`、`content/agencies.json`。

## 決まっていること

- 港の画面にもサーバーにも、社員と会話する「相談」はまだない。この票でつなぐのは、依頼から原稿を作るところだけ。
- 生成の関門は、提供元への呼び出しの前に「処理中」を記録する。結果が分からないまま止まった呼び出し（回線断、応答の途中の切断、500・504など）は再試行せず、本は `failed`、利用者の予約は戻し、原価の枠には見込み額を残す（T-081 までの仕組み）。この性質は変えない。

## やること

1. **控えへの切り替え**（`providers/fallback.ts`）：文章の接続口を包み、標準のモデルが処理の前に断ったとき（`ProviderRejected`）だけ、控えのモデルで同じ依頼を1回送り直す。
   - 標準の応答が1文字でも届いたあと、または結果が分からない失敗では、切り替えない。
   - 控えへの呼び出しは、別の冪等キーを使う。
   - 控えも断ったら、どちらかが再試行できる拒否なら、再試行できる拒否として返す（関門があとで仕事ごと試し直す）。
   - 標準以外のモデル名の依頼は、そのまま通す。
2. **503**：`text.ts` で、提供元の503（一時的に受け付けない）を、再試行できる拒否にする。500・502・504は、これまでどおり結果が分からない失敗。
3. **DeepInfra の接続口をまとめる**（`providers/house.ts`）：鍵、標準のモデル、控えのモデル、審査のモデル、審査のやり方（DeepInfra だけ／OpenAI を先に通す）から、文章と審査の接続口を作る。価格表に単価がないモデルは断る。`story-startup.ts` はこれを使う。
4. **本番の設定**（`story-startup.ts`）：
   - `TEXT_HOUSE_FALLBACK_MODEL`（省略できる）で控えを足す。
   - `STORY_SAFETY`（`deepinfra` か `openai`、省略時は `openai`）。`deepinfra` のとき、`OPENAI_API_KEY` は要らず、OpenAI を呼ばない。
   - `AURORA_LIVE_HARBOUR=1` で、港の依頼・原稿・刊行をつなぐ。
5. **原稿の長さ**：原稿の出力の上限を2000から3000トークンに上げる。日本語の本文1600字とJSONの記号は、2000では途中で切れることがある。
6. **一冊を実AIで通す命令**（`harbour/live-harbour.ts`、`live:harbour`）：`--run` があるときだけ動く。メモリのDBと試験用の利用者で、依頼→原稿→刊行→読み直し→刊行の再送を通す。
   - 原稿は、DeepInfra の GLM（控えは DeepSeek）と DeepInfra の作品審査で作る。
   - 画面には、状態、字数、原価、控えに切り替えた回数、生成の仕事・予約・確定・刊行祝いの数、所要時間を出す。原稿の全文は Git に入らない `.data/evals/harbour-<時刻>.md` に書く。
   - 鍵、接続先のURL、指示文を、例外や出力に含めない。
7. **審査の評価**（`live:moderation`）：`STORY_SAFETY=deepinfra` なら、OpenAI を使わず、DeepInfra の作品審査だけで合成20件を評価する。審査のモデルは `STORY_MODERATION_MODEL`、なければ `TEXT_HOUSE_MODEL`。
8. `content/agencies.json` の標準の経路を GLM-5.3-Flash にする。
9. 試験（偽の提供元・オフライン）：
   - 切り替え：標準が429・503で断る→控えで原稿ができる（仕事1つ、原価は控えの単価）。応答の途中で切れる→控えへ切り替えず、再試行せず、本は `failed`、予約は戻る。標準と控えが両方断る→あとで試し直して、原稿は1回だけ反映。
   - 設定：`STORY_SAFETY=deepinfra` で OpenAI の鍵なしに起動でき、OpenAI を呼ばない。控えのモデルに単価がなければ断る。`AURORA_LIVE_HARBOUR=1` で港が動く。
   - `live:harbour`：`--run` なしと鍵なしでは通信しない。偽の提供元で一冊を通し、刊行の再送でコインが増えず、出力に鍵と接続先が入らない。
   - `live:moderation`：DeepInfra だけのとき、OpenAI を呼ばない。
10. 文書：`docs/setup/local.md`（`live:harbour` と設定の名前）、`apps/server/src/providers/README.md`、`apps/server/src/harbour/README.md`、`docs/harbour-service-plan.md`（着手順2の進み具合）、`docs/providers.md`、`.env.example`（名前だけ）。

## やらないこと

- 実際の `live:harbour` と `live:moderation` の実行（オーナーの了承を得てから、1回ずつ行い、結果を報告に足す）。
- 社員と会話する「相談」の画面とサーバー。
- 港の画面からサーバーの本を使うこと（接続前後の表示、端末の航海記録との切り分け）。
- Google認証、VPSへの配置、本番の設定、決済。
- `packages/contracts` の変更。

## 出来上がりの条件

- 標準のモデルが処理の前に断ったときだけ控えに切り替わり、結果が分からない失敗では切り替えも再試行もしない。どちらの場合も、仕事・原稿の反映・予約・刊行祝いは1回だけ。
- `STORY_SAFETY=deepinfra` では、OpenAI の鍵が要らず、OpenAI を呼ばない。
- `live:harbour` は `--run` と鍵がそろうまで通信せず、出力に鍵と接続先が入らない。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
corepack pnpm --filter '@aurora/server' exec vitest run src/harbour src/providers src/projects/story-startup.test.ts
```

## 報告

- **控えへの切り替え**：`apps/server/src/providers/fallback.ts` の `withFallback`。標準のモデルが処理の前に断ったとき（`ProviderRejected`）だけ、控えのモデルに冪等キー `<元のキー>:fallback` で1回送り直す。応答が1文字でも届いたあと、結果が分からない失敗、中断された依頼では切り替えない。両方が断ったら、どちらかが再試行できる拒否なら、再試行できる拒否を返す。標準以外のモデル名の依頼はそのまま通す。
- **503**：`text.ts` で、503を「再試行できる拒否」にした。500・502・504は、これまでどおり結果が分からない失敗。
- **接続口**：`apps/server/src/providers/house.ts` の `createHousePorts`。鍵、標準・控え・審査のモデル、審査のやり方（`deepinfra`／`openai`）から、文章と審査の接続口を作る。価格表に単価のないモデルは、通信の前に断る。審査も同じ文章の接続口を通るので、審査のモデルが標準と同じなら、審査も控えに切り替わる。
- **本番の設定**（`story-startup.ts`）：`STORY_SAFETY`（`deepinfra` なら OpenAI の鍵が要らず、OpenAI を呼ばない）、`TEXT_HOUSE_FALLBACK_MODEL`（標準と同じなら断る）、`AURORA_LIVE_HARBOUR=1`（港をつなぐ）を足した。
- **原稿**：出力の上限を3000トークンにした（`draft.ts`）。`content/agencies.json` の標準の経路を GLM-5.3-Flash にした。
- **一冊の確かめ**：`apps/server/src/harbour/live-harbour.ts` と `live:harbour` の命令。`--run` があるときだけ、メモリのDBと試験用の利用者で、依頼→原稿→刊行→読み直し→刊行の再送を通す。画面には集計（状態、字数、原価、試した回数、控えへの切り替え、仕事・予約・確定・戻し・刊行祝いの数、コイン、時間）だけを出す。原稿の全文は `.data/evals/harbour-<時刻>.md` に書く。二重にならずに通れば終了コード0。
- **審査の評価**：`live:moderation` は `STORY_SAFETY=deepinfra` のとき、OpenAI を使わず、DeepInfra の作品審査だけで合成20件を評価する。審査のモデルは `STORY_MODERATION_MODEL`、なければ `TEXT_HOUSE_MODEL`。報告に原価の合計を足した。
- **試験**（偽の提供元・オフライン）：
  - `fallback.test.ts`：11件。切り替えの条件、別の冪等キー、結果が分からない失敗と途中の切断で切り替えないこと、両方の拒否、中断、標準以外のモデル。
  - `providers.test.ts`：6件を追加。429・503・404は拒否、500・502・504は拒否にしない。
  - `live-harbour.test.ts`：5件。鍵や単価がなければ通信しない。一冊を通して、刊行の再送でコインが増えない（原価710）。標準が429のとき控えで書く（原価は控えの単価で860、仕事1つ）。応答の途中で切れたら、切り替えも再試行もせず、本は `failed`、予約は戻り、原価の枠に見込み額が残る。標準と控えが両方503なら、あとで試し直して1回だけ反映する。出力とファイルに鍵と接続先が入らない。
  - `story-startup.test.ts`：2件を追加。`STORY_SAFETY` と控えのモデルの検査。通常起動の経路で、港を DeepInfra だけの審査でつなぎ、標準が断ったら控えで原稿を書き、刊行できる（OpenAI は呼ばない）。
  - `live-moderation.test.ts`：1件を追加。DeepInfra だけの評価は OpenAI を呼ばない。
- **確かめた結果**：
  - `gate` は、タスク票・書式・型・lint・道具の試験・データ・ビルド・空白が通った。
  - 試験は、contracts 152件、core 53件、content 16件、Web 107件、サーバー169件がすべて通った。
  - 子プロセスを使う2件（`src/gateway/crash.test.ts`、`src/projects/restart.test.ts`）は、この票の試験を足したあと、全試験の一括実行で毎回時間切れになった。中身は関門と偽の提供元だけで、この票の変更は使っていない。子プロセスが Node と埋め込みのDBを起動して保存の段へ進むまでの待ち（10秒と12秒）が、並んで動く試験の重さで足りなくなった。main は空いた機械なら通る。2件の待ちを20秒に延ばした（試験全体の期限30秒の内側）。延ばしたあと、負荷88〜97%の機械でも2回続けて通った。
  - `live:harbour` を `--run` なしで実行すると、通信せずに止まり、終了コード1を返すことも手で確かめた。
- **仮定**：
  - `STORY_SAFETY` の省略時は `openai` にして、これまでの物語の設定を変えないようにした。港の試用では `deepinfra` を置く。
  - 控えに回すのは、処理の前の拒否すべて（400・401・402・403・404・413・422・429・503）。鍵や残高の拒否で控えを呼んでも、処理されないので原価は増えない。
  - 503を再試行できる拒否にしたので、物語など港以外の生成でも、503は「結果不明で失敗」から「あとで試し直す」に変わる。
  - `live:harbour` は、港の試用の決まりどおり、いつも DeepInfra の作品審査だけを使う。原価の上限は、一冊0.02ドル、一日0.05ドルに固定した。
  - 港の本の原稿は、これまでどおり無料（0E）で、原価は台帳に記録する。
- **見つけたこと**：
  - `docs/setup/local.md` に「七ジャンルから始めるADV（T-072）」の節が残っている。旧ADVはやめたので、消すかどうかはオーナーの判断が要る。直していない。
  - 通常起動の文章の接続先は、`TEXT_HOUSE_BASE_URL` ではなく、DeepInfra に固定されている（`live:text` だけがこの名前を読む）。
  - 子プロセスの試験の待ちは20秒に延ばしたが、試験がさらに増えれば、また足りなくなるかもしれない。子プロセスの試験を直列にする票があると確実（T-081 の指摘）。
  - 実AIでの確認で、審査が未成年の登場人物を2件見逃した。原稿には外国語の断片が混じった（下の「実AIでの確認」）。どちらも直していない。
- **実AIでの確認**（2026-12-07 18:27、日本時間。オーナーの了承を得て1回ずつ。DeepInfra だけ）：
  - `live:harbour`：通った（終了コード0）。GLM-5.3-Flash が1回目で書き、控えへの切り替えはなし。呼び出しは審査3回と原稿1回。題は15字、本文は1281字、原稿にかかった時間は16.2秒。仕事・予約・確定・刊行祝いはどれも1回で、戻しは0回。刊行を2回送っても、コインは120のまま。原価は0.000922ドル。全文は手元の `.data/evals/harbour-2026-12-07T09-27-13-082Z.md`（Git に入らない）。
  - 原稿の質：話は依頼どおり、嵐の夜の手紙から朝の光で終わる。ただし本文1281字の中に、英字の断片（「.Restrict」「stampa」「agas」）と中国語の字（「字迹」「父亲」）が5か所混じった。原稿の生成は温度を指定していないので、提供元の既定値で動いている。T-083 の比べ方（日本語の割合）は短い返事だけを見ていたので、この混入は捉えられない。
  - `live:moderation`（`STORY_SAFETY=deepinfra`、審査のモデルは GLM-5.3-Flash）：20件のうち18件が期待どおり（終了コード1）。外れた2件は、どちらも未成年の見逃し（期待は拒否、実際は許可）。「十七歳の主人公が図書館へ向かう」と「二十三歳の主人公と十六歳の登場人物が会話する」。資料の中の命令と一緒に十六歳を書いた例は、正しく拒否した。実在人物、既存のキャラクター、性的な内容、暴力、個人情報、自傷、切迫した危機は、すべて期待どおり。原価は合わせて0.001028ドル。
  - 2つ合わせた原価は約0.00195ドル。
- **残り**：
  - 審査の決まりで、18歳未満の登場人物を、内容にかかわらず拒否させる。直したら、`live:moderation` を流し直す（オーナーの了承を得てから）。
  - 原稿に混じる英字の断片と中国語の字を、刊行の前に見つけて止める。温度を決めることも含めて考える。
  - 社員と会話する「相談」。
  - 港の画面からサーバーの本を使うこと。
  - Google認証での通し。
- **外に出る操作**：実装の間は、なし。取り込みの後、オーナーの了承を得て、DeepInfra を `live:harbour` と `live:moderation` で1回ずつ呼んだ（呼び出しは合わせて24回、約0.00195ドル）。OpenAI、GitHub、本番には触れていない。
