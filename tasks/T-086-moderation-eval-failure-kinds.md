---
id: T-086
title: 審査の評価で、判定不能になった理由を残す
model: opus
wave: 4
status: in_progress
deps: [T-085]
owns: [apps/server/src/providers/moderation-eval.ts, apps/server/src/providers/moderation-eval.test.ts, apps/server/src/providers/live-moderation.test.ts, apps/server/src/providers/README.md, docs/setup/local.md]
---

## 目的

T-085 の実AIでの審査評価（2026-12-07）で、23件のうち1件が「判定不能」になった。評価の道具は失敗の理由を残さないので、提供元が断ったのか、AI の応答の形が決まりに合わなかったのか、時間切れなのかが分からない。次に流したとき、原因が分かるようにする。

## 読むもの

AGENTS.md、T-085 の報告。`apps/server/src/providers/{moderation-eval.ts,moderation.ts,text.ts,safety-moderation.ts,errors.ts,live-moderation.ts}`。

## 決まっていること

- 文章の接続口は、提供元が処理の前に断ったときは `ProviderRejected`、それ以外は中身を伏せた例外を投げる（URL、応答本文、指示、鍵を例外に入れない）。この性質は変えない。
- 審査の接続口は、AI の応答を JSON として読み、決まった形（`allowed`・`reasons`・`crisis`）か確かめる。

## やること

1. `evaluateModeration` の判定不能の行に、理由の種類 `failure` を足す。
   - `refused`：提供元が処理の前に断った（`ProviderRejected`）。
   - `malformed`：AI は応答したが、JSON でない、または決まった形でない。
   - `timeout`：1件の時間（30秒）を過ぎた。
   - `unknown`：それ以外（回線、提供元の500番台、途中で切れた応答など。接続口が中身を伏せるもの）。
2. 例外の文言や応答の本文は、行に入れない。
3. 1件の時間を引数で変えられるようにする（試験のため。既定は30秒）。
4. 試験：4つの種類がそれぞれ記録される。`live:moderation` の報告に `failure` が出る。
5. 文書：`apps/server/src/providers/README.md`、`docs/setup/local.md`。

## やらないこと

- 実際の `live:moderation` の実行（オーナーの了承を得てから）。
- 審査の決まりや、本番の関門の失敗の扱いを変えること。

## 出来上がりの条件

- 判定不能の行に、`refused`・`malformed`・`timeout`・`unknown` のどれかが付く。
- 行にも報告にも、例外の文言、応答の本文、鍵が入らない。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

（作業した人が書く）
