---
id: T-042
title: ADVの作品棚から過去の物語を読み返す
model: gpt
wave: 2
status: done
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

- 作品棚は20件単位で新しい順。拠点の所有者を照合し、古い作品も本文と発表結果を読める。作品詳細の表示は舞台と共用。ChromeでG12の部屋に2作を作り、発表済みの古い作品と未発表の新しい作品を切り替えた。HTTPで指定作品より前の一覧と、別利用者の404を確認。gate通過。
