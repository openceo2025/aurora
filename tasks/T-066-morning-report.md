---
id: T-066
title: 両方の拠点で前日の結果と次の提案を受け取る
model: gpt
wave: 3
status: done
deps: [T-039, T-062, T-063, T-064, T-065]
owns: [apps/server/migrations/0120_morning_reports.sql, apps/server/src/auth/entry.test.ts, apps/server/src/projects/**, apps/web/src/features/home/**, apps/web/src/features/story/**, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/lab/ui/index.tsx, packages/core/src/index.ts, docs/setup/local.md]
---

## 読むもの

docs/01-product.md の5と6、docs/02-oshi.md の5、docs/03-ceo.md の6、docs/04-town-and-market.md の3、docs/11-engagement.md の5、docs/08-quality-bar.md、T-039、T-063。

## 出来上がりの条件

- 両方の拠点で日本時間の前日までに発表した作品のうち、前日に発表・反応があった公開作品を振り返れる。前日に届いた反応と得たコインだけを集計する。
- AI住民と利用者の反応が分かる。実際に届いた評を次の提案に取り込み、前日に購入された会場内の順位があれば伝える。
- 同日・同拠点で読了済みの報告は繰り返さない。別の拠点、翌日、未発表と取り下げ、本人以外との境界を試験する。
- 次の制作へ進める。初対面と初発表の場面は維持する。

## 報告

- 前日に発表または反応があった公開作品の出来事を拠点単位で集計する。会場の順位は前日の購入件数から既存の計算を使う。一番最近発表した対象作の題名と評を紹介し、台本から次の依頼に進める。
- 読了は日本時間の日付と拠点で保存し、初対面と初発表を優先する。日付の境目、集計対象、順位、重複、別拠点と他人からの読み書きをサーバー試験で検査した。Chromeの390×844で両方の拠点から昨日の結果、評、次の制作、再訪時の読了を確認した。`/lab/ui` の「昨日の結果」はサーバーなしで開ける。
- 置いた仮定。現在公開中の作品を対象とし、購入による順位はAI住民の購入で計算する。報告は次に拠点を開いたときに読み込む。通知の配信は別の開発。
- `corepack pnpm run gate` は全段通過。別環境が必要な既存試験3件はスキップ。外部接続・支払い・公開の操作はなし。
