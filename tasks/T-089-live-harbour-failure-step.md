---
id: T-089
title: 実AIで港を通して止まったとき、どの段で、なぜ止まったかを残す
model: opus
wave: 4
status: done
deps: [T-088]
owns: [apps/server/src/providers/errors.ts, apps/server/src/providers/text.ts, apps/server/src/providers/providers.test.ts, apps/server/src/providers/moderation-eval.ts, apps/server/src/harbour/live-harbour.ts, apps/server/src/harbour/live-harbour.test.ts, apps/server/src/harbour/README.md, docs/setup/local.md]
---

## 目的

2026-12-08、T-088のあとに実AIで港の作品を1回通したら、文章を書く前の審査で `provider_unknown` になって止まった（T-088の報告）。今の集計では、どの審査（依頼の指示・依頼文・文章）で、どんな理由（審査の応答が読めない、回線が切れた、提供元が5xx、途中で終わった など）で止まったかが分からない。次に流したときに原因が分かるよう、止まった段と理由を集計に残す。

## 読むもの

AGENTS.md、`tasks/T-088-harbour-server-works.md` の報告、`tasks/T-086-moderation-eval-failure-kinds.md`。
`apps/server/src/providers/text.ts`、`errors.ts`、`moderation.ts`、`moderation-eval.ts`、`fallback.ts`、`apps/server/src/gateway/index.ts`、`apps/server/src/harbour/live-harbour.ts`。

## 決まっていること

- 文章の接続口は、結果が分からない失敗を、提供元の本文・URL・鍵・指示を含まない一つの例外にまとめている。この方針は変えない。
- 関門の扱い（結果が分からない失敗は再試行しない）は変えない。

## やること

1. **文章の接続口の理由**：結果が分からない失敗の例外（`ProviderUnknown`）に、中身を含まない理由の符号を付ける。
   - 文言は今と同じ。
   - 符号の例：`http_500`、`network`、`stream`、`bad_packet`、`error_packet`、`finish_<理由>`、`no_done`、`no_usage`、`no_text`、`too_long`、`aborted`。
2. **`live:harbour` の集計**：審査と文章の呼び出しで起きた失敗を、`failures` に順に残す。
   - 段：`instructions`（依頼の指示の審査）、`brief`（依頼文の審査）、`writing`（文章を書く）、`review`（できた文章の審査）。
   - 種類：T-086 と同じ `refused`・`malformed`・`timeout`・`unknown`。
   - 中身を含まない詳しさ：接続口の理由の符号、JSONでない、形の違い（Zodの符号と項目名）、審査の結果が届かない など。
3. 試験：
   - 接続口の理由の符号（5xx、回線、途中で切れる、エラーの包み、終わりの理由、[DONE]がない、本文がない）。
   - `live:harbour` が、審査の応答が読めない（JSONでない、項目が余る）ときと、文章の途中で切れたときに、段と理由を残す。
   - 集計に鍵・接続先・本文が入らない。
4. 文書：`apps/server/src/harbour/README.md`、`docs/setup/local.md` の「港の作品を実AIで通す」。

## やらないこと

- 審査を作り直す仕組み（読めない応答のときに審査だけやり直す など）。原因が分かってから別の票で決める。
- 関門と生成の仕事の記録の形。

## 出来上がりの条件

- `live:harbour` が止まったとき、集計を見れば、どの段で、どの種類の失敗かが分かる。
- 例外と集計に、提供元の本文・URL・鍵・指示が入らない。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

取り込んだあと、オーナーの了承（2026-12-08「直してから流して」）に従って `live:harbour -- --run` を1回流し、結果を報告に書く。

## 報告

2026-12-08、Opus。

### 変えたこと

- `providers/errors.ts`：結果が分からない失敗の例外 `ProviderUnknown`（`reason` に中身を含まない符号）を足した。文言は前と同じ「文章の生成結果を確かめられませんでした。」。
- `providers/text.ts`：結果が分からない失敗に理由の符号を付けた。
  - `http_<状態>`（500・502・504 など）、`network`（応答が届く前の失敗）、`stream`（読み取りの途中で切れた）。
  - `bad_packet`、`error_packet`、`finish_<理由>`（英小文字と_のみ。ほかは `finish_other`）。
  - `no_done`、`no_usage`、`no_text`、`no_body`、`too_long`、`aborted`（時間切れや中止は、どこで止まってもこれ）。
  - 断り（`ProviderRejected`）と関門の扱いは変えていない。
- `providers/moderation-eval.ts`：`failureOf` を外から使えるようにした（`signal` は省略可）。
- `harbour/live-harbour.ts`：審査と文章の呼び出しを包み、失敗を `failures` に起きた順に残す。
  - 段：`instructions`・`brief`・`writing`・`review`。
  - 種類：T-086 と同じ4つ。
  - 詳しさ：接続口の符号、`not_json`、Zodの符号と項目名（例：`unrecognized_keys:note`）、`no_decision`、`extra_reply`、断りなら `retryable`／`final`。
  - 段の見分けは、依頼の指示と依頼文を、同じ作品から作る依頼（`draftRequest`）と突き合わせて行う。
- 試験：
  - 接続口の理由（7種の応答、接続できない、中止）。例外と理由に本文・接続先が入らない。
  - `live:harbour` で、指示の審査がJSONでない（予約の前で止まる）、依頼文の審査に余分な項目、できた文章の審査が途中で切れる、文章が途中で切れる、両方503のあと試し直して通る、を確かめる。集計に応答の中身・鍵・接続先が入らない。
- 文書：`apps/server/src/harbour/README.md`、`docs/setup/local.md`。

### 確かめ方

- `corepack pnpm run gate`：全段通過（lint の警告もなし）。

### 置いた仮定

- 応答の中身は、集計にも記録のファイルにも残さない。形の違いは、Zodの符号と項目名（英数字と_の24字まで）だけを残す。
- 審査の部品の2つの文言（「検査結果が届きませんでした。」「検査結果の後に余分な応答が届きました。」）は、文言で見分けている。文言を変えると `other` になる。

### 見つけたこと（直していない）

- 審査の評価（`live:moderation`）の行には、まだ接続口の理由の符号を出していない。必要なら同じ `failureDetail` を使える。

### 外に出る操作

作業中はなし。取り込みのあと、オーナーの了承（2026-12-08「直してから流して」）に従って `live:harbour -- --run` を1回流す（結果は下）。

### 実AIでの確かめ（2026-12-08、オーナーの了承あり）

- `live:harbour -- --run` を1回。結果は失敗：`outcome: provider_unknown`、予約0、お祝い0、1.9秒。
- `failures`：`[{ step: "brief", kind: "malformed", detail: "invalid_type:crisis" }]`。依頼文（`{"kind":"text","brief":…}`）の審査で、GLM の応答の `crisis` が抜けていたか、真偽でなかった。ほかの項目の違いはない（余分な項目もない）。
- 審査の温度は0なので、同じ依頼文では同じ応答になりやすい。T-088 のあとの1回目（理由は不明、4.2秒）も同じ原因の見込みが高い。T-088 の前の形（`{"format":"小冊子","brief":…}`）では、12-07に2回とも通っていた。
- 審査の形の決まりでは、許可（`allowed: true`）なら `crisis` は必ず `false` になる。許可の応答で `crisis` だけが抜けているなら、危機なしと読んでも決まりと食い違わない。これをどう扱うかは次の票で決める。
