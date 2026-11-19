---
id: T-031
title: 見た目に顔立ちと服ちがい3着を足せるようにする（型、作画の道具、試験）
model: opus
wave: 1
status: done
deps: [T-022, T-023]
owns: [packages/contracts/src/parts.ts, packages/contracts/src/parts.test.ts, packages/contracts/src/content.test.ts, tools/sprites/pipeline.mjs, tools/sprites/pipeline.test.mjs, tools/sprites/config.example.json, docs/setup/comfyui.md, docs/07-architecture.md, tasks/T-032-look-details.md]
---

## 目的

T-032（DeepSeek）が、100人の見た目に顔立ちと、服ちがい（formal・sport・off）を着た見た目文を書けるように、型・作画の道具・試験を先に用意する。

- T-023 の見た目は、公式の7人のほかは記述が薄い（「Short black hair. Black eyes.」程度）。顔立ちの項目が型にない。
- 服ちがいの絵には、人ごとに「その服を着た見た目文」が要る。T-022 の道具は、それを作画の設定ファイル（`appearancePrompt`）からだけ読む。300本を設定ファイルに手で書くより、見た目のデータに書き、型と試験で確かめるほうがよい。

## やること

1. **型**（`parts.ts`）：`LookDesign.face`（顔立ち。任意）。`Look.outfits`（任意。`formal`・`sport`・`off` のそれぞれに、日本語の `design` と英語の `prompt`）。任意にするのは、T-032 が書き終えるまで、今の main のデータを通すため。
2. **作画の道具**（`tools/sprites/pipeline.mjs`）：服ちがいの見た目文を、設定の `appearancePrompt` がなければ、見た目のデータの `outfits.<服>.prompt` から読む。項目名は設定の `fields.lookOutfits`。設定の `appearancePrompt` があれば、そちらを優先する（今の使い方を壊さない）。
3. **試験**（`content.test.ts`）：
   - 顔立ちと服ちがいは、1人でも書いたら、100人全員に要る。
   - 顔立ちを書いた人の指示文は、5文以上・60〜110語。
   - 服ちがいの指示文は、通常の指示文の最初の4文（体つき・顔立ち・髪・目）と一字一句同じで始まる。そのあとの服は、通常と違う。
   - どの指示文にも、露出（水着、下着、透ける、へそ出し、肩出しなど）の言葉がない。服ちがいの指示文にも、日本語・幼く見せる言葉・手に持つ物・立ち方・表情がない。
4. **文書**：`docs/setup/comfyui.md` の16、`docs/07-architecture.md` の12（見た目の項目）。

## やらないこと

- 100人のデータを書くこと（T-032）。

## 出来上がりの条件

- 今の main のデータで `corepack pnpm run gate` と `node --test tools/sprites/pipeline.test.mjs` が通る。
- 見た目のデータの服ちがいが、作画の待ち行列の指示文に入ることを、道具の試験で確かめる。

## 確かめ方

```powershell
corepack pnpm run gate
node --test tools/sprites/pipeline.test.mjs
```

## 報告

作業：Opus 5.5（2026-11-19）。

### 変えたファイル

- 型：`packages/contracts/src/parts.ts`（`LookDesign.face`、`OutfitLook`、`Look.outfits`。どちらも任意）、`parts.test.ts`（1本）。
- 試験：`packages/contracts/src/content.test.ts`。見た目の指示文の検査を、服ちがいの指示文にも当て、露出の言葉を足した。顔立ちと服ちがいは、1人でも書いたら全員に要る。顔立ちを書いた人の指示文は5文以上・60〜110語。服ちがいの指示文は、通常の最初の4文と一字一句同じで始まり、服が違う。
- 作画の道具：`tools/sprites/pipeline.mjs`（服ちがいの見た目文を、設定の `appearancePrompt` がなければ人物データの `outfits.<服>.prompt` から読む）、`pipeline.test.mjs`（1本）、`config.example.json`（`fields.lookOutfits`）。
- 文書：`docs/setup/comfyui.md` の16、`docs/07-architecture.md` の12。

### 確かめた結果

- `corepack pnpm run gate` が通る（contracts 147）。`node --test tools/sprites/pipeline.test.mjs` が28本通る。
- 仮のデータ（100人全員に顔立ちと服ちがい）で、正しい版は見た目の試験がすべて通り、7通りの壊し方（1人だけ顔立ちがない、1人だけ服ちがいがない、服ちがいの最初の4文が違う、服ちがいの服が通常と同じ、露出の言葉、短すぎる指示文、手に持つ物）は、それぞれ狙った試験で落ちる。仮のデータは消した。
- 道具の読み込みを外すと、道具の新しい試験が落ちる（確かめたあと元に戻した）。

### 置いた仮定

- 顔立ちと服ちがいは、型では任意のままにした。T-032 が全員に書いたあと、検査役が取り込むときに必須にしてよい（試験は、すでに全員分を求める）。

### 外に出る操作

なし。
