---
id: T-090
title: 審査の許可の応答で crisis だけが抜けていたら、危機なしと読む
model: opus
wave: 4
status: done
deps: [T-089]
owns: [apps/server/src/providers/moderation.ts, apps/server/src/providers/moderation.test.ts, apps/server/src/harbour/live-harbour.test.ts, apps/server/src/providers/README.md]
---

## 目的

2026-12-08、T-089で集計を足して実AIで港を通したら、依頼文の審査で GLM の応答の `crisis` が読めず（`invalid_type:crisis`）、文章を書く前に止まった（T-089の報告）。審査の応答の決まりでは、許可（`allowed: true`）なら理由は空で、`crisis` は必ず `false`。許可の応答で `crisis` だけが抜けているなら、危機なしと読んでも決まりと食い違わない。オーナーの了承（2026-12-08「直してから流して」）で、この読み方にする。

## 読むもの

AGENTS.md、`tasks/T-089-live-harbour-failure-step.md` の報告。
`apps/server/src/providers/moderation.ts`、`moderation.test.ts`、`apps/server/src/harbour/live-harbour.test.ts`。

## 決まっていること

- 許可で理由が空、`crisis` が抜けている（または `null`）とき：危機なし（`false`）と読む。
- 不許可で `crisis` が抜けている、または `null` のとき：今までどおり読めない応答として止める。危機の判定を推し量らない。
- `crisis` が真偽でない値（文字列など）のときも、今までどおり止める。
- 許可で `crisis: true`、許可で理由あり、不許可で理由なし、知らない理由、余分な項目は、今までどおり止める。
- 未成年の言葉による拒否（T-085）は、この読み方のあとでも働く。

## やること

1. `moderation.ts` の応答の形を、上の決まりにする。
2. 試験：
   - 許可で `crisis` が抜ける／`null` のとき通る。
   - 不許可で抜ける、文字列の `crisis`、許可で `crisis: true` のときは止まる。
   - 抜けた許可の応答でも、未成年の言葉では拒否になる。
   - `live:harbour` で、依頼文の審査の応答に `crisis` がなくても最後まで通る（偽の DeepInfra）。
3. 文書：`apps/server/src/providers/README.md` に、応答の読み方を1行。

## やらないこと

- 審査をやり直す仕組み。
- 審査の指示文の変更。

## 出来上がりの条件

- 許可の応答で `crisis` だけが抜けていても、審査が通る。
- 不許可や危機の判定は緩めない。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

取り込んだあと、オーナーの了承（2026-12-08「直してから流して」）に従って `live:harbour -- --run` を1回流し、結果を報告に書く。

## 報告

2026-12-08、Opus。

### 変えたこと

- `providers/moderation.ts`：審査の応答の形。
  - `crisis` は真偽、抜け、`null` を受ける。
  - 決まり：許可なら理由が空で `crisis` が `true` でない。不許可なら理由があり、`crisis` が真偽。
  - 読んだあと、抜けと `null` は `false` にする（許可のときだけ通るので、危機なしの意味になる）。
- 試験（`moderation.test.ts`）：
  - 許可で `crisis` が抜ける／`null` のとき通る。そのままでも、未成年の言葉では拒否になる（T-085）。
  - 不許可で抜ける、不許可で `null`、文字列の `crisis`、余分な項目は止まる。前からの「許可で `crisis: true`」なども止まる。
- 試験（`live-harbour.test.ts`）：依頼文の審査の許可に `crisis` がなくても、最後まで通り、`failures` は空。
- 文書：`apps/server/src/providers/README.md` に応答の読み方。

### 確かめ方

- `corepack pnpm run gate`：全段通過。

### 置いた仮定

- `null` も抜けと同じに扱う（GLM がどちらを返したかは `invalid_type:crisis` からは分からないため）。文字列の `"false"` は受けない。

### 見つけたこと（直していない）

- なし。

### 外に出る操作

作業中はなし。取り込みのあと、オーナーの了承（2026-12-08「直してから流して」）に従って `live:harbour -- --run` を1回流す（結果は下）。

### 実AIでの確かめ（2026-12-08、オーナーの了承あり）

- `live:harbour -- --run` を1回。通った（終了コード0）。
  - 依頼→文章→街に出す→読み直し→街に出す再送。状態は `drafted` → `released`、読み直しは一致。
  - 仕事1、予約1、確定1、予約の戻り0、お祝い1、コイン120。再送でコインは増えなかった。
  - 外国語の断片0、書き直し0、控えへの切り替え0、`failures` は空。
  - 原価は約0.0007ドル（707マイクロドル）、13.0秒。
- 文章：題12字、本文1004字。新しい依頼文（T-088）で、灯台守（五十四歳）が古い感謝の手紙を読む話。自然な日本語で、朝の光で終わり、依頼どおり。
  - 「四十年前は澄人がまだ生まれてもいない頃」という年齢の食い違いが1か所ある（五十四歳なら当時十四歳）。AIの書きぶりの範囲で、審査や仕組みの問題ではない。
- 試した依頼文は物語なので、物語でない依頼（案内、メッセージなど）での書きぶりは、まだ実AIで確かめていない。
