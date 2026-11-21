---
id: T-034
title: 拠点と秘書の任命を利用者ごとに保存する
model: gpt
wave: 2
status: in_progress
deps: [T-002, T-005, T-021, T-033]
owns: [apps/server/src/homes/**, apps/server/src/api/view.ts, apps/server/src/commands/dispatch.ts, apps/server/migrations/0070_homes.sql, apps/web/src/net/reduce.ts, apps/web/src/lab/launch-cast.ts, packages/contracts/src/commands.ts, packages/contracts/src/events.ts, packages/contracts/src/parts.ts]
---

## 目的

同じアカウントで「支える」と「率いる」の拠点を一つずつ作り、箱庭の秘書をあとから交代できるようにする。

## 読むもの

- [製品企画](../docs/01-product.md) の4、[構成](../docs/07-architecture.md) の拠点と命令、T-005とT-033の報告。

## やること

- 初版で選べる人物の番号を定義し、画面とサーバーで同じ一覧を使う。
- 既存の拠点作成・切り替えの命令をつなぐ。箱庭の秘書の交代命令と、拠点更新の出来事を共通の型に加えてよい。
- 事務所の任命と人物を分けて保存する。一度選んだ人物を再び選ぶと同じ人物を使う。命令の権限・冪等性・書き込みの取引には既存の仕組みを使う。

## 出来上がりの条件

- 両入口を持つ利用者の拠点と選択が写しに出る。ほかの利用者の拠点には触れない。
- 書き直しで拠点・人物・仕事の番号を失わない。変更の出来事のあと、画面は拠点の写しを読み直す。
- 埋め込みDBの試験で、作成、再試行、交代、他人の拠点への拒否を確かめる。

## 報告
