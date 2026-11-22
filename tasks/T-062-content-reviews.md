---
id: T-062
title: 発表した作品の中身を読み、街で評を返す
model: gpt
wave: 2
status: in_progress
deps: [T-040, T-054, T-061]
owns: [apps/server/src/projects/**, apps/server/src/market/**, apps/server/migrations/0090_market_reviews.sql, packages/contracts/src/world.ts, apps/web/src/features/town/**, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/stage/WorkDetails.tsx, docs/setup/local.md, .env.example]
---

## 読むもの

docs/04-town-and-market.md の3、docs/07-architecture.md の6、T-040、T-054、T-061。

## 出来上がりの条件

- 発表した物語と診断の内容を評価し、良かった点と次への提案を本人に返す。試用の評と実AIの評を区別する。
- 実AIは既存の生成関門、審査と原価上限を通す。明示して有効化する。中断、再発表、失敗で原価や反応を二重計上しない。
- 評を住民の反応の計算に使う。取得できなかった場合にも公開と閲覧は続けられる。

## 報告
