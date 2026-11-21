---
id: T-037
title: ローカル起動で初版ADVの制作を動かす
model: gpt
wave: 2
status: in_progress
deps: [T-036]
owns: [apps/server/src/main.ts, apps/server/src/projects/local-preview.ts, docs/setup/local.md]
---

## やること

既存の制作処理を、開発用の明示オプションで通常のサーバー起動に接続する。専用の埋め込みDB、試用利用者、偽の提供元と手元の保存先を使う。

## 出来上がりの条件

通常の HTTP 経路で初版ADVの拠点を作り、物語を完成させ、本人だけが本文を読める。既存の通常起動と外部接続は維持する。

## 報告
