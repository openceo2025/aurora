---
id: T-040
title: ローカルの街で発表した作品にAI住民が反応する
model: gpt
wave: 2
status: done
deps: [T-011, T-037, T-039]
owns: [packages/core/src/index.ts, apps/server/migrations/0080_market_reactions.sql, apps/server/src/market/**, apps/server/src/ledger/index.ts, apps/server/src/projects/commands.ts, apps/server/src/projects/index.ts, apps/server/src/projects/local-preview.ts, apps/web/src/features/story/Story.tsx]
---

## 読むもの

[街と売れ行き](../docs/04-town-and-market.md)、T-011、T-039、台帳と発表処理。

## 出来上がりの条件

- 発表で反応を予約し、既存の計算が決めた時刻に作品と台帳へ反映する。
- 再試行・二重実行でも二重計上せず、AI住民としてADVに反応が流れる。
- ローカル試用では評価未接続時の固定値を使い、外部の評価APIは呼ばない。

## 報告

- 既存の売れ行き計算で反応を予約し、作品・コインの台帳・出来事・処理済み印を同じ取引で記録する。発表の再送でも予約は重複しない。ChromeとローカルDBで、閲覧・拍手・購入が各1件届き、作品と残高に11コインが記録されたことを確認。全体ゲート通過。試用中は評価のない作品に中間の固定点を使い、外部評価APIは呼ばない。
