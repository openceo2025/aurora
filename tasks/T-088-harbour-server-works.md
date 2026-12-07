---
id: T-088
title: サーバーの港の「本」を「作品」にし、種類（いまは文章）で持つ
model: opus
wave: 4
status: in_progress
deps: [T-087]
owns: [packages/contracts/src/harbour.ts, packages/contracts/src/harbour.test.ts, packages/contracts/src/commands.ts, packages/contracts/src/events.ts, apps/server/src/harbour/**, apps/server/migrations/0150_harbour_works.sql, apps/server/src/projects/story-startup.test.ts, docs/07-architecture.md, docs/setup/local.md, docs/harbour-service-plan.md]
---

## 目的

2026-12-07のオーナー決定：作ったものを本に見立てない（[製品の芯](../docs/01-product.md) の4）。T-087で港の街（端末の記録）から本を外した。サーバーの港（T-081、T-084、T-085）は、まだ「本・形式・謎解きの答え・刊行（shelve）・書店」の形で持っている。これを、街と同じ「作品・種類・街に出す（release）」の形にそろえる。

## 読むもの

AGENTS.md、`docs/01-product.md`、`docs/harbour-service-plan.md`、`docs/07-architecture.md`、`tasks/T-087-town-without-books.md`。
`packages/contracts/src/harbour.ts`、`commands.ts`、`events.ts`、`harbour.test.ts`。
`apps/server/src/harbour/*`、`apps/server/migrations/0140_harbour.sql`、`apps/server/src/db/migrate.ts`、`apps/server/src/projects/story-startup.test.ts` の港の試験。

## 決まっていること

- 共通の型（`packages/contracts`）の港の部分は、この票で変えてよい。
- 適用済みの移行ファイルは書き換えない（指紋で止まる）。新しい移行を足す。
- 本番のデータベースはまだない。ローカルの試用のデータベースにある本は、作品に移して残す。
- 画面の港はまだサーバーを使っていない（端末の記録だけ）。画面は変えない。

## やること

1. **型**：
   - 本の番号・写し・状態 → 作品（`HarbourWorkId`、`HarbourWorkView`、`HarbourWorkState`）。
   - 種類は `HarbourKind`（いまは `text`）。形式（小冊子・謎解き・絵札）と答えはなくす。
   - 状態の `shelved` → `released`、`shelvedAt` → `releasedAt`。写しは `{ works }`。
2. **命令と出来事**：
   - `harbour.commission`（`workId`・`companyId`・`kind`・`brief`）。
   - `harbour.edit`（`workId`・`title`・`body`）。
   - `harbour.shelve` → `harbour.release`。
   - 出来事 `harbour.book_changed` → `harbour.work_changed`（`work`）。
3. **データベース**：新しい移行で `harbour_books` を `harbour_works` に移す。
   - 種類は全部 `text`。
   - 謎解きの答えは、街の読み替え（T-087）と同じく本文の末尾に「答え：…」として残す（1600字に収める）。
   - `shelved` → `released`。
4. **サーバー**：
   - 命令・写し・ワーカーを作品の形にする。お祝いは街に出したときに1作1回、120コイン（冪等キー `harbour:<作品>:release`）。
   - 文章の依頼文は、物語に限らず依頼に合った文章を書くよう頼み、答えを求めない。
   - 模擬の書き手、`live:harbour` の集計と記録も合わせる。
5. **試験**：
   - いまの港の試験を新しい形で通す。
   - 古い本（刊行済み・謎解き・原稿中）を入れたデータベースを新しい移行で移し、作品・状態・時刻・答えが残ることを確かめる。
   - 形式や答えを持つ古い命令は通らない。
6. **文書**：`apps/server/src/harbour/README.md`、`docs/07-architecture.md`、`docs/setup/local.md` の港の段、`docs/harbour-service-plan.md`。

## やらないこと

- 画面（`apps/web`）。港の画面をサーバーにつなぐのは別の票。
- 新しい種類（絵、アプリなど）と、部屋の物。
- 実AIでの確かめ（`live:harbour`）。オーナーの了承があるときだけ。
- 古い出来事（`harbour.book_changed`）の書き換え。出来事は追記だけ。

## 出来上がりの条件

- 共通の型・命令・出来事・データベース・サーバーの港に、本・形式・答え・刊行・書店が残らない（移行ファイルの移し替えの部分と、過去の記録を除く）。
- 古い本が、作品として失われずに移る。
- 街に出したお祝いは1作に1回。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

（作業した人が書く）
