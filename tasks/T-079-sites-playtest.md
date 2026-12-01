---
id: T-079
title: スマホ試遊用の汐灯港をSitesに載せる
model: gpt
wave: 4
status: in_progress
deps: [T-078]
owns: [apps/web/src/features/world/Island.tsx, apps/web/src/features/world/interiors.spec.ts, docs/setup/sites.md, README.md]
---

## 目的

オーナーがスマホの同じURLで汐灯港の進捗を試せるようにする。

## 読むもの

AGENTS.md、T-078、README.md、docs/setup/local.md、Sitesスキル、港の入口と試遊の試験。

## 出来上がりの条件

- 航海記録から遊ぶ入口と、静的配信のルートから四社と書房へ直接入れる試遊リンクがある。
- 現在のWebビルドをオーナー用の非公開Sitesにデプロイし、その状態とURLを確認する。
- 同じSiteを更新する手順、保存先、確認済みの範囲を記す。

## 報告
