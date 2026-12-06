---
id: T-082
title: カイ・航・凪・蓮の横歩きを、踏み出しとすれ違いのコマにそろえる
model: opus
wave: 4
status: in_progress
deps: [T-080]
owns: [apps/web/public/world/interiors/kai.webp, apps/web/public/world/interiors/ritsu.webp, apps/web/public/world/interiors/nagi.webp, apps/web/public/world/interiors/ren.webp, apps/web/scripts/world/**, apps/web/src/features/world/walk.spec.ts, docs/media/T-082/**]
---

## 目的

澪（T-080）と同じく、カイ・航・凪・蓮が室内を左右に歩くとき、脚が前へ運ばれて見え、床を滑らず、上半身が跳ねたりねじれたりしないようにする。

## 読むもの

AGENTS.md、T-080、`apps/web/scripts/world/interiors.md`、`apps/web/scripts/world/side-walk.mjs`、`apps/web/src/features/world/{Worker.tsx,interiors.ts,walk.spec.ts}`、`apps/web/public/world/interiors/{kai,ritsu,nagi,ren}.webp`。

## 現状（2026-12-06、main edc4190）

- 4人とも、横歩き2コマ（左から2・3番目）の足の開きが同じ。腕の振りだけが入れ替わり、脚が前後に入れ替わらない。体は進むのに脚の形が変わらず、床を滑って見える。
- 2コマで頭と胴の位置がずれる。カイは頭が4.7px、胴が3.8px後ろへ動く。
- 航（ritsu）の横歩き1コマ目と正面、凪の正面と横歩き2コマは、手前・奥歩きより約7%小さく、上に寄せて描かれている。足元が基準線より10〜14px上にあり、床から浮く。航は横歩き2コマの大きさが違い、交互に出すと12px上下に跳ねる。

## やること

1. `side-walk.mjs` を4人に使えるように広げ、各人の横歩き1コマ目を材料に、踏み出しとすれ違いの2コマを作る。上半身は同じ絵を使い、すれ違いで1px上げる。凪はスカートの下のブーツを、カイ・航・蓮は股から下の脚を、体の下へ寄せる。
2. 航と凪の正面・横歩きのコマを、手前・奥歩きと同じ背丈に拡大し、足元を基準線に、胴の横中心をコマの中央にそろえる。
3. 澪のシートは変えない。道具は何度実行しても同じシートを出す。
4. `walk.spec.ts` のシートの検査を5人全員に広げる。背丈と足元の基準線がコマ間でそろうことも確かめる。
5. 修正前後の短い録画（PC幅・スマホ幅、左右）を `docs/media/T-082/` に残す。

## やらないこと

- 手前・奥歩きの絵、歩く速さ・経路・コマ送りのコード、会話の立ち絵、部屋の背景、澪のシート。

## 出来上がりの条件

- 4人とも、左右の横歩きで顔の向き・移動方向・脚の運びが一致し、踏み出しとすれ違いが交互に出る。
- 横歩き2コマで上半身の絵が同じ（すれ違いの上下1pxの弾みを除く）。
- 正面・横歩き・手前・奥歩きの背丈と足元の基準線が、各人でそろう。胴の横中心が正面と横歩きでコマの中央にある。
- `gate` と港のブラウザ試験が通る。

## 確かめ方

```powershell
corepack pnpm run gate
corepack pnpm --filter '@aurora/web' exec playwright test -c src/features/world/playwright.config.ts
```

録画は `docs/media/T-082/` で、修正前と修正後を見比べる。

## 報告

（作業した人が埋める）
