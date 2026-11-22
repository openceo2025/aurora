---
id: T-064
title: 広場の作品に利用者が拍手を送る
model: gpt
wave: 3
status: in_progress
deps: [T-011, T-061, T-062, T-063]
owns: [apps/server/migrations/0110_work_applause.sql, apps/server/src/auth/entry.test.ts, apps/server/src/projects/**, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/features/town/**, docs/setup/local.md]
---

## 読むもの

docs/04-town-and-market.md の3と4、docs/08-quality-bar.md、T-011、T-061、T-062。

## 出来上がりの条件

- 両方の入口から同じ広場や会場の作品を開き、ほかの利用者の公開作品に拍手を送れる。
- 拍手は無料。同一の利用者・作品で1回、日本時間で1日10件まで。二重送信と再発表でも増えない。
- 本人の作品と公開前・取り下げ後の作品には送れない。同意と操作元を確認する。
- 利用者の拍手をAI住民の反応と別に表示する。作者の拠点には既存の出来事を使って届く。拍手を送った人の情報は表示しない。
- 公開状態を確認し、集計と出来事を同じトランザクションで更新する。拍手で残高を変えない。

## 報告
