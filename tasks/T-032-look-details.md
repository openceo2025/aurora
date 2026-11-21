---
id: T-032
title: 100人の見た目を書き足す（顔立ち、髪と目、服ちがい3着）
model: deepseek
wave: 1
status: in_progress
deps: [T-031]
owns: [content/looks/**]
---

## 目的

T-023 の見た目は、公式の7人のほかは記述が薄い（「Short black hair. Black eyes.」程度）。立ち絵は、まず見た目の指示文から基準の絵を1枚描き、そこから150枚を描き分ける（T-022、[docs/setup/comfyui.md](../docs/setup/comfyui.md) の15・16）。記述が薄いと、基準の絵で似た顔が並び、100人が見分けられない。

また、服ちがい（発表の場の formal、朝の運動の sport、休日の off）の絵には、人ごとに「その服を着た見た目文」が要る。これも、この票で書く。

## 読むもの

- [AGENTS.md](../AGENTS.md)、[tasks/T-023-looks.md](T-023-looks.md)（決まりと、検査役の確認）
- [docs/10-art-brief.md](../docs/10-art-brief.md)（1、3、10）
- [docs/characters/](../docs/characters/README.md) の7人の設定書の「見た目」
- `packages/contracts/src/parts.ts`（`Look`、`LookDesign`、`OutfitLook`）
- `packages/contracts/src/content.test.ts`（「データを足す票の出すもの」の見た目の試験）
- `content/outfits.json`（服ちがいが使われる場面）
- `tools/sprites/config.example.json` の `styles` と `commonPrompt`（指示文に毎回付く、絵柄と構図の共通文。同じことを見た目に書かない）

## やること

`content/looks/` の100ファイルを書き足す。

1. **`design.face`（新しく足す、日本語）**：顔の輪郭、眉、目元の形、鼻、口、肌の色合い、目立つ特徴1〜2つ（ほくろ、そばかす、えくぼ、太い眉、八重歯、など）。
2. **`design.hair` と `design.eyes` を具体にする**：
   - 髪：色、長さ、髪型（前髪、分け目、質感、結い方）のうち3つ以上。
   - 目：色と形（切れ長、たれ目、つり目、丸い、二重、一重など）。
3. **`prompt`（英語）を書き直す**。文の並びを固定する。①〜④は、それぞれ1文。
   1. 年齢・性別・体つき（例 `A 26-year-old man, tall and lean.`）
   2. 顔立ち
   3. 髪
   4. 目
   5. 服（`design.outfit` のまま）
   6. 身につける物（`design.props` のまま。なければ省く）
   - 全体で60〜110語。
4. **`outfits` を足す**：`formal`・`sport`・`off` の3着。それぞれ `design`（服の説明、日本語）と `prompt`（英語）。
   - `prompt` は、上の①〜④を一字一句そのまま写し、そのあとに、その服と身につける物を書く（試験で確かめる）。
   - **formal**：発表の場や、催しの結果発表で着る、改まった服。その人の通常の服の系統と、主の色（`themeColor`）を残す。
   - **sport**：平日の朝、体を動かすときの服（ジャージ、トレーニングウェアなど）。
   - **off**：休日、家でくつろぐ服（ゆったりした部屋着）。寝間着や下着に見えるものにしない。

**変えないもの**：`id`、`gender`、`style`、`flavor`、`themeColor`、`sprites`、`recommend`、`design` の `age`・`build`・`outfit`・`props`・`stance`・`habit`。

## 決まり

- 指示文（通常も、服ちがいも）は、見た目だけを書く。手に持つ物、立ち方、表情、絵柄の言葉（anime、watercolor、photo など）を書かない。絵柄と構図は共通文が付ける。
- 名前、作品名、作家名、「〜風」、実在の人物を書かない。年齢を幼く見せる言葉（child、kid、teen、school uniform、petite、baby face など）を書かない。
- 服：露出の多い服、水着、下着、透ける素材、へそ出し、肩出しを作らない。文字やロゴの入った服、細かすぎる柄を避ける。sport も、体の線が出すぎないもの。
- 散らし方：顔の輪郭・目元・目立つ特徴の組が同じ人を、2人作らない。肌の色合いも、全員を同じにしない。目立つ特徴は、傷やけがに見えないもの。
- 公式の7人（直 m001、宵 m002、慧 m003、巧 m004、芹 f001、澄香 f002、千晴 f003）は、設定書の「見た目」と食い違わないように書く。設定書に顔の記述があれば、それを使う。服ちがいも、設定書の人物らしさ（主の色、好み）に合わせる。
- 今ある内容（髪の色と長さ、服の系統）は変えない。具体にするだけ。

## 出来上がりの条件

- 100人すべてに `design.face` と `outfits`（3着）がある。試験は、1人でも書いたら全員に求める（途中では落ちてよい）。
- 見た目の試験を通る。指示文は5文以上・60〜110語で、手に持つ物・立ち方・表情・露出の言葉がない。服ちがいの指示文は、通常の①〜④と一字一句同じで始まる。
- 似た2人がいない（顔の輪郭・目元・目立つ特徴の組。控え室に表を作って確かめ、報告に書く）。
- `corepack pnpm run gate` が通る。
- この票は、検査役が確かめて取り込む。検査役は、公式の7人と、無作為に20人を全部読む。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
