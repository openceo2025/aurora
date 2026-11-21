---
id: T-045
title: 公開前の検査を文章モデルの接続口に実装する
model: gpt
wave: 2
status: in_progress
deps: [T-044]
owns: [apps/server/src/providers/moderation.ts, apps/server/src/providers/moderation.test.ts, apps/server/src/providers/README.md]
---

## 読むもの

docs/01-product.md の6、docs/04-town-and-market.md の公開前の検査、packages/contracts/src/ports.ts。

## 出来上がりの条件

- 指定された文章モデルに、文章と画像を資料として渡し、Auroraの理由コードで結果を返す。
- 応答が欠ける、形式が違う、判定が矛盾する場合は通さない。中断と原価は既存の接続口に従う。
- 偽物で検証する。提供元の採用と実接続は別に確認する。

## 報告
