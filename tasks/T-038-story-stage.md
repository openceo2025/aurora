---
id: T-038
title: 支えるの舞台から物語を作り発表する
model: gpt
wave: 2
status: in_progress
deps: [T-006, T-035, T-037]
owns: [apps/web/src/features/story/**, apps/web/src/features/home/Home.tsx, apps/web/src/app/AppRoutes.tsx]
---

## 読むもの

[「支える」](../docs/02-oshi.md) の3と4、[制作試用](T-037-local-story-runtime.md)、舞台と通信の実装。

## 出来上がりの条件

- アカウントの「支える」の拠点から、選んだ人物の実素材を使ったADVへ入る。
- 台詞から利用者の言葉を受け取り、物語の制作を開始する。サーバーの進捗、結果と発表を表示する。再読み込み後も同じ結果に戻れる。
- ローカル試用モードでChromeから通す。

## 報告
