---
id: T-069
title: 発表したミニゲームにも内容を読んだ評を届ける
model: gpt
wave: 3
status: in_progress
deps: [T-062, T-065, T-068]
owns: [apps/server/src/market/reviews.ts, apps/server/src/market/reviews.test.ts, apps/server/src/projects/story-startup.test.ts, apps/web/src/features/town/Town.tsx, docs/setup/local.md]
---

## 読むもの

docs/04-town-and-market.md の3、docs/05-catalogue.md の2、T-062、T-065、T-068の報告。

## 出来上がりの条件

- ミニゲームを発表すると、手がかり・選択肢・結果から良い点と次への提案を出す。
- 実AI用は既存の予算と審査に通し、同じ作品の再発表で重複しない。動作・見た目は評の対象外と明示する。
- 鍵なしの試用では、試用だと分かる評を返す。既存の診断・物語の評と、失敗時に公開を続ける動作を保つ。

## 報告
