---
id: T-077
title: 五人の相棒と育つ制作室の会話・歩行を作る
model: gpt
wave: 4
status: in_progress
deps: [T-076]
owns: [apps/web/src/features/world/**, apps/web/public/world/**, apps/web/scripts/world/**, docs/01-product.md, README.md]
---

## 目的

社員全員から相棒を選び、空の会社で一緒に働き始めるゲーム体験を整える。

## 読むもの

AGENTS.md、T-076、docs/01-product.md、docs/08-quality-bar.md、港の序章・制作室・地図・保存・試験。

## 出来上がりの条件

- 全社員から選べる。既定の呼び名は社長で変更できる。開業後はその会社で相棒との会話から始まる。
- 窓・壁・外の景色を受け継ぐ空の部屋に、使える機能に対応した家具を置く。家具と人物の縮尺を合わせる。
- 社員は同じデフォルメ具合の歩行差分で室内を歩き、会話中は止まって正面を向く。透過立ち絵と画面下の台詞枠で会話する。
- 地図で入れる建物を押すと点線で対象を示してから入室する。既存記録とスマホ幅・PC幅を検査する。

## 報告
