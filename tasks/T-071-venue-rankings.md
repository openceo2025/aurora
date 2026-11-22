---
id: T-071
title: 書店とゲームセンターで今日と昨日の順位を見られるようにする
model: gpt
wave: 3
status: in_progress
deps: [T-061, T-064, T-066, T-069, T-070]
owns: [apps/server/src/projects/**, apps/web/src/features/town/**, apps/web/src/lab/ui/index.tsx, docs/setup/local.md]
---

## 読むもの

docs/03-ceo.md の6、docs/04-town-and-market.md の2〜4、docs/08-quality-bar.md、T-011、T-061、T-066。

## 出来上がりの条件

- 書店とゲームセンターで新着、今日の順位、昨日の順位を選べる。両入口で同じ順位を表示する。
- 日本時間の日付ごとに、AI住民が購入した件数で会場内に順位を付ける。人の拍手、コインの額、公開していない作品は順位に使わない。
- 順位の作品を一覧から読んだり遊んだりできる。拠点の報告と同じ順位の計算を使う。
- 日付境界、同順位の順序、公開の取り下げ、同意、購入のない日を試験する。

## 報告
