---
id: T-053
title: 一般の安全審査の接続部品を追加する
model: gpt
wave: 2
status: done
deps: [T-052]
owns: [apps/server/src/providers/safety-moderation.ts, apps/server/src/providers/safety-moderation.test.ts, apps/server/src/providers/README.md]
---

## 読むもの

docs/providers.md の7、packages/contracts/src/ports.ts、OpenAI公式の審査仕様。

## 出来上がりの条件

- 一般の安全審査の判定を既存の検査の型へ変換する。
- 応答異常時は通さず、外部呼び出しなしで変換と通信の形を確認する。

## 報告

- OpenAIの安全審査へ文章と画像を送り、理由、公開可否、危機のフラグを既存の契約に変換する部品を追加した。
- 不完全な応答と中断は失敗にした。通信の形と判定変換を模擬応答で検証し、全体検査を通過した。
- 通常起動への採用、公開前の分類との組み合わせ、精度の確認を残した。外部API・公開・課金は行っていない。
