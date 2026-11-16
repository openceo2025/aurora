---
id: T-028
title: 検査と直し（Sonnet が行った T-001・T-021・T-027）
model: opus
wave: 1
status: in_progress
deps: [T-001, T-021, T-027]
owns: [apps/server/src/**, packages/contracts/src/content.test.ts, content/prompts/director/banned.json, docs/setup/local.md, tasks/T-023-looks.md, tasks/T-024-sprite-catalogue.md, tasks/T-025-personalities.md]
---

## 目的

T-001、T-021、T-027 は、票に `model: opus` とあったが、Sonnet 5.5 が行った。Opus 5.5 が検査役として読み直し、見つけた問題を直す。

## 見つけた問題（読み直しで）

1. `content/prompts/director/banned.json` の「また来て(ね|よ|ください)?」は、最後が省略できるため、「また来てくれたんですね！」という歓迎の台詞まで落とす。久しぶりの来訪を喜ぶ場面が出なくなる（T-009 のデータ）。
2. 名前の試験（`content.test.ts`）が「直、」に当たるため、「正直、」のような、ふつうの言葉で落ちる（T-027）。
3. 記録に、データベースのエラーの `detail`（「Key (email)=(…)」など、個人を特定できる値）が残る（T-001）。
4. pg のトランザクションで、取り消し（rollback）に失敗した接続を、そのままプールへ戻している。int8 の読み方を、バイナリの形でも差し替えている（T-001）。
5. 終了のときの失敗を扱っていない。起動に失敗したとき、データベースを閉じずに終わる（T-001）。
6. 本番の `PUBLIC_ORIGIN` に、http や ftp が通る（T-001）。
7. データを足す票（T-023 見た目、T-024 絵の目録、T-025 関係・声）の出すデータを検査する試験がない。T-024 の「close の50枚が situations.json と一字一句同じ」を、機械で確かめる場所がない（T-021）。

## やること

上の1〜7を直し、それぞれに、直す前なら落ちる試験を付ける（pg の2点は、本物の PostgreSQL がないと再現できないので、報告に書く）。

## 出来上がりの条件

- 1〜7が直っている。直す前の形に戻すと落ちる試験がある（pg を除く）。
- `corepack pnpm run gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
