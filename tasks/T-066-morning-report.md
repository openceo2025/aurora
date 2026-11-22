---
id: T-066
title: 両方の拠点で前日の結果と次の提案を受け取る
model: gpt
wave: 3
status: in_progress
deps: [T-039, T-062, T-063, T-064, T-065]
owns: [apps/server/migrations/0120_morning_reports.sql, apps/server/src/auth/entry.test.ts, apps/server/src/projects/**, apps/web/src/features/home/**, apps/web/src/features/story/**, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/lab/ui/index.tsx, docs/setup/local.md]
---

## 読むもの

docs/01-product.md の5と6、docs/02-oshi.md の5、docs/03-ceo.md の6、docs/04-town-and-market.md の3、docs/11-engagement.md の5、docs/08-quality-bar.md、T-039、T-063。

## 出来上がりの条件

- 両方の拠点で日本時間の前日までに発表した作品のうち、前日に発表・反応があった公開作品を振り返れる。前日に届いた反応と得たコインだけを集計する。
- AI住民と利用者の反応が分かる。実際に届いた評を次の提案に取り込み、前日に購入された会場内の順位があれば伝える。
- 同日・同拠点で読了済みの報告は繰り返さない。別の拠点、翌日、未発表と取り下げ、本人以外との境界を試験する。
- 次の制作へ進める。初対面と初発表の場面は維持する。

## 報告
