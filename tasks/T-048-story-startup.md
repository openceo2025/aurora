---
id: T-048
title: 通常起動で物語の制作を明示的に有効にする
model: gpt
wave: 2
status: done
deps: [T-047, T-045]
owns: [apps/server/src/main.ts, apps/server/src/projects/story-startup.ts, apps/server/src/projects/story-startup.test.ts, .env.example, docs/setup/local.md]
---

## 読むもの

T-045、T-047、docs/providers.md の標準の頭脳と原価、apps/server/src/config.ts。

## 出来上がりの条件

- 明示した設定が揃った通常起動でだけ、物語制作と審査の接続部品を組む。
- 提供元と単価を固定し、利用者と全体の原価上限を設定する。不備のあるときは起動前に止める。
- 通常の試験では提供元を模擬し、外部APIを呼ばない。

## 報告

- 通常起動に明示有効化を追加。Google認証、米国を含む同意国、価格表に登録された生成・審査モデルと、見積もり・利用者・全体の原価上限を検査する。
- 接続はT-015で標準候補としたDeepInfraに固定。制作価格は既存の2Eを使用。新規利用者への残高付与と審査モデルの精度評価は残した。
- Google認証の模擬セッションと提供元の模擬応答で初回制作、公開前審査、本文取得を検証。全体検査を通過した。実際の外部API・公開・課金は行っていない。
