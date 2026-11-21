---
id: T-042
title: ADVの作品棚から過去の物語を読み返す
model: gpt
wave: 2
status: in_progress
deps: [T-041]
owns: [apps/server/src/projects/local-preview.ts, apps/server/src/projects/shelf.ts, apps/web/src/features/story/**, apps/web/src/stage/**]
---

## 読むもの

[「支える」](../docs/02-oshi.md) の3、T-038・T-041の報告、作品の保存と舞台の表示。

## 出来上がりの条件

- ADVの部屋から、作った物語を新しい順に開ける。前の物語も本文・発表結果・反応を読み返せる。
- 一覧はページを分け、拠点の所有者だけが取得できる。作品選択が制作中の状態を変更しない。
- ローカル試用のChromeで2作品を作り、古い作品を開く。

## 報告
