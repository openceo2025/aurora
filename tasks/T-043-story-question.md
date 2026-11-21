---
id: T-043
title: ADVの最初の物語に一度だけ分かれ道を出す
model: gpt
wave: 2
status: in_progress
deps: [T-036, T-038]
owns: [packages/contracts/src/catalogue.ts, content/recipes/story.json, content/recipes/prompts/story/write.md, apps/server/src/projects/**, apps/web/src/features/story/Story.tsx, apps/web/src/stage/Stage.tsx]
---

## 読むもの

[支える](../docs/02-oshi.md) の4、T-012とT-038の報告。

## 出来上がりの条件

- 物語の構想ができた段階で、一度だけ方向を選ぶ。おすすめ、おまかせ、初回の期限を扱う。
- 回答を本文の生成指示へ渡して、完成まで進む。切断時に再試行できる。
- 初回の作り方を、サーバーの試験とブラウザで確認する。

## 報告
