---
id: T-043
title: ADVの最初の物語に一度だけ分かれ道を出す
model: gpt
wave: 2
status: done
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

- 物語のレシピと本文の指示、レシピの型、制作ルートと試験、StoryとStageを変更した。
- おすすめを「あたたかい余韻」、もう一方を「小さな驚き」にした。初回は20秒でおまかせになり、通信失敗時は同じ選択を再送できる。
- 全体検査を通過。サーバー試験で選んだ方向が本文生成へ渡ること、ChromeでH14の初回ADVから回答して完成作品を開けることを確認した。
- 開発用の文章生成を使用した。外部APIやComfyUIは呼んでいない。
