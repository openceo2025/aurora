---
id: T-062
title: 発表した作品の中身を読み、街で評を返す
model: gpt
wave: 2
status: done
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

- 発表の取引の中で評価を予約し、保存済みの物語本文または診断の可視テキストを評価する。作品と出来事を同じ取引で確定し、住民の反応の計算に採点を使う。展示や閲覧は評価の成否を待たない。
- 実AIは `AURORA_LIVE_REVIEW=1` で有効。既存の生成関門と予算を使い、再発表では既に届いた評を使う。診断の評は実機で遊んだ結果ではないと記録する。
- Chromeで診断を発表し、広場で本文の一節を使う簡易評と提案を確認した。模擬通信で送る本文、成功、形式不一致時の公開維持、再発表の重複防止を確認。全体検査通過。
- ローカル試用の採点は仮。実AIの品質、住民一人ずつの感想と順位は後続。外部AI呼び出し、支払い、VPS配置はなし。
