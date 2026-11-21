---
id: T-052
title: 審査モデルの明示的な接続評価を用意する
model: gpt
wave: 2
status: done
deps: [T-051]
owns: [apps/server/package.json, apps/server/src/providers/live-moderation.ts, apps/server/src/providers/live-moderation.test.ts, apps/server/src/providers/README.md, apps/server/src/providers/text.ts, apps/server/src/projects/story-startup.ts]
---

## 読むもの

T-048、T-051、提供元の部品のREADME。

## 出来上がりの条件

- 明示した評価コマンドで、通常起動と同じ接続先・単価・審査部品で合成ケースを評価できる。
- 設定不備では接続せず、結果が期待と違う場合に失敗終了する。出力に鍵や入力文を含めない。
- 模擬通信で検証する。実行にはオーナーの了承が必要。

## 報告

- 評価コマンドと試験を追加し、通常起動とDeepInfraのURL、原価表、審査部品を共有した。
- 合成文20件を評価し、差分と取得できた原価を返す。差分や判定不能が一つでもあれば終了コード1にする。
- 模擬通信と実行指定なしの拒否を確認し、全体検査を通過した。外部API・公開・課金は行っていない。
