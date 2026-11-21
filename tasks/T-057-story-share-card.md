---
id: T-057
title: 発表した物語の共有カードを配信する
model: gpt
wave: 2
status: done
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

- 作品用ホストに共有用PNGを追加し、公開ページのメタデータで作品タイトル、作品URL、カードURLを返す。
- 画像は物語共通のデザインとした。ローカル試験でPNGの形式と1200×630の寸法、公開前・別ホスト・取り下げ後の404を確認し、全体検査を通過した。
- 本番ドメインと共有先のプレビューは未確認。外部API、公開、課金は行っていない。
