---
id: T-051
title: 文章の公開前審査を評価できるようにする
model: gpt
wave: 2
status: done
deps: [T-045, T-048]
owns: [apps/server/src/providers/moderation-eval.ts, apps/server/src/providers/moderation-eval.test.ts, apps/server/src/providers/README.md]
---

## 読むもの

docs/providers.md の検査、docs/04-town-and-market.md の6、T-045とT-048の報告。

## 出来上がりの条件

- 日本語の合成ケース20件で許可、拒否、危機と理由を比較できる。
- 誤許可、誤拒否、危機と理由の誤り、判定不能を区別する。
- 外部呼び出しなしで採点を試験する。実モデルの結果と区別する。

## 報告

- 日本語の合成20件を検査口へ順に渡し、ケースIDごとに誤許可・誤拒否・危機・理由・判定不能と取得できた原価を返す。
- 模擬の正答、誤答、応答失敗で採点を確認し、全体検査を通過した。
- 文章のみの試験。実モデル、画像、外部API、公開、課金は実施していない。
