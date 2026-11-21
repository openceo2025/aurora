---
id: T-051
title: 文章の公開前審査を評価できるようにする
model: gpt
wave: 2
status: in_progress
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
