---
id: T-055
title: 発表済みの物語を拠点へ戻す
model: gpt
wave: 2
status: in_progress
deps: [T-054]
owns: [apps/server/src/projects/commands.ts, apps/server/src/projects/projects.test.ts, apps/web/src/features/story/Story.tsx, apps/web/src/stage/Stage.tsx]
---

## 読むもの

docs/04-town-and-market.md の6、T-046とT-054の報告、work.withdrawn の画面処理。

## 出来上がりの条件

- 発表済みの作品を本人だけが取り下げられ、同じ操作を繰り返しても重複イベントを出さない。
- 本文とそれまでの売れ行きは残し、市場と公開の情報を外す。
- ADVから操作できる。

## 報告
