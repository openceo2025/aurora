---
id: T-050
title: ADVで制作前に価格を確認する
model: gpt
wave: 2
status: in_progress
deps: [T-049]
owns: [packages/contracts/src/world.ts, packages/contracts/src/commands.ts, apps/server/src/projects/commands.ts, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/story-startup.test.ts, apps/web/src/features/story/Story.tsx]
---

## 読むもの

docs/06-economy.md の2、T-049の報告。

## 出来上がりの条件

- 制作入力で、サーバーから取得した価格を送信前に表示する。
- 表示価格と予約額がずれた場合は制作を始めず、残高が足りない場合は理由を伝える。
- 価格が追加される前のスナップショットと命令を読み取れる。

## 報告
