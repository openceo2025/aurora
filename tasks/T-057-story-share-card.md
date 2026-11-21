---
id: T-057
title: 発表した物語の共有カードを配信する
model: gpt
wave: 2
status: in_progress
deps: [T-056]
owns: [apps/server/src/projects/public-story.ts, apps/server/src/projects/story-card.png, apps/server/src/projects/story-startup.test.ts, docs/setup/local.md]
---

## 読むもの

T-056とdocs/04-town-and-market.md の5。

## 出来上がりの条件

- 発表した物語のページに作品タイトルと共有画像のメタデータを持たせる。
- 画像は作品用ホストだけで配信し、作品を取り下げると配信を止める。
- ローカル試験で画像の形式と公開状態の切り替えを確認する。

## 報告
