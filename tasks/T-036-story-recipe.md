---
id: T-036
title: 初版ADVのショートストーリーを制作処理につなぐ
model: gpt
wave: 2
status: done
deps: [T-012, T-035]
owns: [packages/content/src/content.test.ts, content/recipes/story.json, content/recipes/prompts/story/**, apps/server/src/projects/projects.test.ts, apps/server/src/projects/test.fixture.ts]
---

## 目的

初版ADVの物語を既存の制作と発表の処理で扱えるようにする。

## 読むもの

- [支える](../docs/02-oshi.md) の4、T-012、ショートストーリーの下書き。

## 出来上がりの条件

- 実行用の品目、構想と本文の指示を追加する。
- ローカルの偽の提供元を使い、最初の作品を開始し、完成と発表まで通す。

## 報告

- 実行用の品目と構想・本文の指示を追加した。既存の品目に合わせて、本文の検査後に書店へ発表できる構成。偽の提供元とローカルDBで開始・本文の保存・発表を確認した。品目試験8件と全体ゲートが通過。外部APIや公開操作は行っていない。本編画面と起動時の制作処理への接続は後続。
