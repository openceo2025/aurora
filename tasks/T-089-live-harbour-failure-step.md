---
id: T-089
title: 実AIで港を通して止まったとき、どの段で、なぜ止まったかを残す
model: opus
wave: 4
status: in_progress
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

（作業した人が書く）
