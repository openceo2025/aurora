---
id: T-080
title: 澪の横歩きを、踏み出しとすれ違いのコマで前へ進んで見せる
model: opus
wave: 4
status: in_progress
deps: [T-078]
owns: [apps/web/public/world/interiors/mio.webp, apps/web/scripts/world/**, apps/web/src/features/world/Worker.tsx, apps/web/src/features/world/interiors.ts, apps/web/src/features/world/interiors.test.ts, apps/web/src/features/world/walk.spec.ts, apps/web/src/features/world/playwright.config.ts, docs/media/T-080/**]
---

## 目的

室内で澪が左右に歩くとき、後退や滑りに見えず、上半身がねじれないようにする。

## 読むもの

AGENTS.md、T-077、T-078、`apps/web/scripts/world/interiors.md`、`apps/web/src/features/world/{Worker.tsx,interior.css,interiors.ts,workshop.spec.ts}`、`apps/web/public/world/interiors/mio.webp`。

## 再現（2026-12-06、main 2cd2f95）

- `/lab/world?interior=studio` を、PC幅1366×850とスマホ幅390×844（スマホ扱い・タッチ）で開いた。動きを減らす設定は無効。乱数を固定し、右へ1回、左へ2回歩く場面を、画面の連番画像から録画した。
- 向きは左右とも進行方向に合っている。右は元の絵、左は左右反転で、顔が進む側を向く。
- 歩行シートの右歩き2コマ（左から2・3番目）は、足の開きが同じ。どちらも後ろ足が左、前足が右にある。1コマ目は後ろ足、2コマ目は前足が接地する。185ミリ秒ごとに交互に出すので、脚が前後に入れ替わらない。2コマ目から1コマ目へ戻るとき、後ろ足が後方に下りて後退に見える。体は毎秒1.65マス進むが脚の形は変わらず、床を滑って見える。
- 2コマ目は胴の中心が1.4px後ろへ寄り、前側の輪郭が6px細い。本を抱える腕と上着の合わせ目がコマごとに動き、上半身がねじれて見える。
- カイ・律・凪・蓮のシートも、横歩き2コマの足の開きは同じ。腕の振りが入れ替わるので、澪ほどは崩れない。

## やること

1. 澪の右歩き2コマを、踏み出し（脚を開く）とすれ違い（脚が体の下で重なる）に作り直す。上半身は同じ絵を使い、すれ違いで1px上げる。胴の横中心をコマの中央に、足元を正面コマと同じ基準線にそろえる。作り直しは道具にして、同じ結果を再び出せるようにする。
2. 歩行のコマ送りを、経過時間ではなく進んだ距離から決める。半歩ぶん進むごとに次のコマへ進める。
3. 回帰試験を足す。コマ送りの単体試験。澪のシートの検査（横歩き2コマの上半身が同じ、すれ違いで足が寄る、横中心がそろう）。室内で左右へ歩くとき、向き・反転・移動方向・コマ送りがそろうことのブラウザ試験。
4. 修正前後の短い録画（PC幅・スマホ幅、左右）を `docs/media/T-080/` に残す。

## やらないこと

- 他の四人のシート、手前・奥歩きの絵、歩く速さ、経路の決め方、会話の立ち絵、部屋の背景。

## 出来上がりの条件

- 左右とも、顔の向き・移動方向・脚の運びが一致する。後ろ足が後方に下りるコマ送りがない。
- 横歩き2コマで上半身の絵が同じ（すれ違いの上下1pxの弾みを除く）。
- 体が半歩進むごとに1コマ進み、足が床を大きく滑らない。
- 設備を避ける経路、会話で正面を向いて止まること、動きを減らす設定で止まること、既存の航海記録の読み込みが従来どおり動く。
- `gate` と港のブラウザ試験が通る。

## 確かめ方

```powershell
corepack pnpm run gate
corepack pnpm --filter '@aurora/web' exec playwright test -c src/features/world/playwright.config.ts
```

録画は `docs/media/T-080/` で、修正前と修正後を見比べる。

## 報告

（作業した人が埋める）
