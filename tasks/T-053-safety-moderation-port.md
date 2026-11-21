---
id: T-053
title: 一般の安全審査の接続部品を追加する
model: gpt
wave: 2
status: in_progress
deps: [T-052]
owns: [apps/server/src/providers/safety-moderation.ts, apps/server/src/providers/safety-moderation.test.ts, apps/server/src/providers/README.md]
---

## 読むもの

docs/providers.md の7、packages/contracts/src/ports.ts、OpenAI公式の審査仕様。

## 出来上がりの条件

- 一般の安全審査の判定を既存の検査の型へ変換する。
- 応答異常時は通さず、外部呼び出しなしで変換と通信の形を確認する。

## 報告
