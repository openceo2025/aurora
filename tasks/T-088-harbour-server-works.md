---
id: T-088
title: サーバーの港の「本」を「作品」にし、種類（いまは文章）で持つ
model: opus
wave: 4
status: done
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

2026-12-08、Opus。

### 変えたこと

- 型（`packages/contracts/src/harbour.ts`）：`HarbourWorkId`・`HarbourWorkView`・`HarbourWorkState`（`drafting`・`drafted`・`released`・`failed`）・`HarbourKind`（`text`）。写しは `{ works }`。形式・答え（`HarbourFormat`・`HarbourAnswer`）はなくした。
- 命令：`harbour.commission`（`workId`・`companyId`・`kind`・`brief`）、`harbour.edit`（`workId`・`title`・`body`）、`harbour.release`（`workId`）。出来事は `harbour.work_changed`（`work`）。
- データベース：`0150_harbour_works.sql` で `harbour_works` を作り、`harbour_books` から移して古い表を消す。
  - 種類は全部 `text`。
  - 謎解きの答えは、本文の末尾に「答え：…」として残す（1600字に収める）。
  - `shelved` → `released`、`shelved_at` → `released_at`。
- サーバー（`apps/server/src/harbour`）：
  - 命令・写し・ワーカーを作品の形にした。お祝いは `harbour:<作品>:release`、120コイン、1作に1回。
  - 文章の依頼文は「物語に限りません。案内、手紙、メッセージ、紹介文など」とし、答えを求めない。返す形は `{"title","body"}`。
  - 模擬の書き手の締めの一文も、本の言葉をやめた。
  - `live:harbour` の集計は、`shelved` → `released`。予約が戻った数は `releases` → `returns`（「街に出す」と紛れないように）。
- 試験：
  - 契約の試験：新しい命令と出来事。本の形の命令（形式・答え・`harbour.shelve`・`bookId`）は通らない。
  - サーバーの港の試験を新しい形で書き直した。
  - 移行の試験を足した。0140 までのデータベースに、刊行済みの謎解き（古い冪等キーの刊行祝いつき）、原稿済み、原稿中、1600字の本文と答え、別の利用者の失敗した本を入れて、0150 で移す。作品・状態・時刻・本文と答え・利用者の分離が残ること、移した作品の再送でお祝いが増えないこと、まだ出していない作品は一度だけ120付くこと、本の形の命令がHTTPで400になることを確かめる。
  - 依頼文の試験（物語に限らない、本の言葉と答えを求めない）。
- 文書：`apps/server/src/harbour/README.md`、`docs/07-architecture.md`（表）、`docs/setup/local.md`（サーバーで試す段、通常起動、実AIで通す段）、`docs/harbour-service-plan.md`。

### 確かめ方

- `corepack pnpm run gate`：全段通過。
- 港の試験だけなら `corepack pnpm --filter @aurora/server exec vitest run src/harbour src/projects/story-startup.test.ts`（32件通過）。
- 実AI（`live:harbour`）では確かめていない。依頼文を変えたので、実AIでの書きぶりと外国語の断片の数は、次に了承を得て `live:harbour -- --run` で見る。

### 置いた仮定

- 本番のデータベースはまだない。ローカルの試用のデータベースにある本は、消さずに作品へ移す。
- 古い出来事（`harbour.book_changed`）は書き換えない（出来事は追記だけ）。画面は読めない出来事を読み飛ばし、番号だけ進める（`apps/web/src/net/store.ts`）。
- お祝いの冪等キーは `:shelve` から `:release` に変えた。移した作品は `released` なので、命令は台帳に触れる前に終わり、お祝いは二度付かない（試験で確かめた）。台帳の `ref`（`harbour:<作品>`）は変えていない。
- 生成の仕事の冪等キー（`harbour:<作品>:draft`、`:rewrite`）は、本の言葉を含まないので変えていない。
- 依頼文に種類（`{"kind":"text","brief":…}`）を入れた。種類が増えたときに、同じ依頼文の形で見分けられるようにするため。
- `live:harbour` の集計の名前を変えた（`released`、`returns`）。外の道具はこの名前を読んでいない。

### 見つけたこと（直していない）

- 利用者の削除の処理はまだない（0140 の注記の「各表を利用者で消す」は、作る時に `harbour_works` も含める）。
- `docs/harbour-service-plan.md` と `docs/providers.md` の2026-12-07の実AIの記録は、当時の形（原稿・刊行・一冊）のまま残した。過去の記録なので書き換えない。
- `docs/05-catalogue.md` の会場「書店」は旧い市場の仕様で、この票の外。

### 外に出る操作

作業中はなし。取り込みのあと、オーナーの了承を得て `live:harbour -- --run` を1回だけ実行した（下）。GitHub、Sites、本番には触れていない。

### 実AIでの確かめ（2026-12-08、オーナーの了承あり）

- `live:harbour -- --run` を1回。結果は失敗：`outcome: provider_unknown`、仕事1、試した回数1、予約0、確定0、お祝い0、コイン0、4.2秒。原価の欄の20000は、結果が分からない呼び出しに残す見込み額（一作品0.02ドル）で、実際の請求は審査1〜2回分。
- 予約の前で止まったので、文章を書く前の審査（依頼の指示か依頼文）で、審査の応答を読めなかったか、回線が切れた。審査の部品は、読めない応答を例外にし、関門は呼び出しの途中の例外を「結果が分からない」として再試行しない。どの審査で、どの理由かは、いまの集計では分からない。
- T-085 の審査の評価で23件中1件が応答を受け取れなかったのと同じ種類と見ている。新しい依頼文の言い回しが原因かどうかは、この1回では分からない（依頼の指示には、前の形と同じく「JSONだけを返します」の一文がある）。
- 新しい依頼文での書きぶりは、まだ確かめられていない。
