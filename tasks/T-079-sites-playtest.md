---
id: T-079
title: スマホ試遊用の汐灯港をSitesに載せる
model: gpt
wave: 4
status: done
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

- オーナーの依頼に基づき、汐灯港のWebビルドをオーナーのみのSites「汐灯港｜Aurora 開発試遊版」に掲載した。サイトは新設し、以後は同じサイトと閲覧範囲を使う。[試遊の入口](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/)
- `Island.tsx` と港のブラウザ試験を更新し、静的配信のトップに `?interior=` を付けると四社・書房の試遊場面へ直接入れるようにした。READMEと `docs/setup/sites.md` に入口、保存先、各室へのリンク、次回の更新手順を記した。
- `corepack pnpm run gate` と、PC・スマホ幅での内観ブラウザ試験4件が通過。配信用の静的ファイルを390×844で開き、新規開始・開業・再開と5室の画像読み込みを確認した。公開先でも航海記録の選択と波止場図案社の表示、凪との会話を確認した。スマホ実機での操作感は未確認。
- 外部操作はSitesの新規作成、専用ソースの同期、版の保存、オーナー用の配信。配信したゲームのコミットは `c4dc6cea0b726f2accc2f64221d8dd17c53ad18b`、Sitesソースは `46e9fb38fdb727b874e22ae709e416aa2e411518`。デプロイは成功した。航海記録はブラウザ内に保存する。
