---
id: T-003
title: 台帳（エネルギーとコイン）
model: opus
wave: 1
status: in_progress
deps: [T-001]
owns: [packages/core/src/index.ts, packages/core/src/ledger/**, apps/server/src/ledger/**, apps/server/migrations/0020_ledger.sql]
---

## 目的

お金に当たる数字を、間違えようのない形で持つ。整数だけ、追記だけ、二重に引かない。

## 読むもの

- [docs/06-economy.md](../docs/06-economy.md)（全部）
- `packages/contracts/src/ledger.ts`、`catalogue.ts`（Economy、Plan）

## やること

1. `packages/core/src/ledger`（純粋な関数）：
   - 記録の列から残高を出す。期限のある付与は、期限の近いものから使う。
   - 予約（reserve）、確定（settle：実費との差を戻す）、取消（release）、失効（expire）。
   - 毎日の無料分：上限まで。日付の境目は日本時間。時刻は引数で受け取る。
   - 原価（米ドル）から定価（E）への換算：倍率と為替は Economy から。切り上げ。
   - コイン：入りと出。残高は負にならない。
2. `apps/server/src/ledger`：
   - 表は追記だけ（更新と削除を、権限かトリガーで禁じる）。冪等キーに一意の制約。
   - 残高を出す関数、予約・確定・取消の関数。状態の更新と `wallet.changed` の出来事を、同じトランザクションで足せる形にする。
   - 1日の原価の上限（利用者ごと、全体）を確かめる関数。
3. 試験：
   - 同じ冪等キーで2回呼んでも、記録は1つ。
   - 予約 → 確定、予約 → 取消の、合計の不変条件。
   - 残高より多い予約は通らない。同時に2つの予約が来ても、残高を超えない。
   - 失効と、期限の近い順の消費。
   - 乱数で多数の操作を当てても、残高が負にならず、記録の合計と合う（種は固定）。

## やらないこと

- 決済（第3波）。ここでは、付与を呼ぶ関数までを作る。
- 画面。

## 出来上がりの条件

- 浮動小数点の計算が、台帳のどこにもない。
- 残高を直接書き換える経路がない。
- 上の試験が全部ある。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
