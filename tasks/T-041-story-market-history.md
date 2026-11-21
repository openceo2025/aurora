---
id: T-041
title: ADVで作品の発表結果と住民の反応を読み返す
model: gpt
wave: 2
status: in_progress
deps: [T-040]
owns: [apps/server/src/market/**, apps/server/src/projects/local-preview.ts, apps/web/src/features/story/**, apps/web/src/stage/Stage.tsx]
---

## 読むもの

[街と売れ行き](../docs/04-town-and-market.md)、T-039・T-040の報告。

## 出来上がりの条件

- 発表済み作品に、街で記録した結果と届いた反応を表示する。再訪でも読める。
- 反応の履歴は作品の所有者だけが読み出せる。配信中と履歴の重複を画面で取り除く。
- ライブの反応と、過去の作品の結果をChromeで確かめる。

## 報告
