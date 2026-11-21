---
id: T-046
title: 公開審査で止まった作品を拠点で読めるようにする
model: gpt
wave: 2
status: in_progress
deps: [T-045]
owns: [apps/server/src/projects/index.ts, apps/server/src/projects/projects.test.ts, apps/web/src/features/story/Story.tsx, apps/web/src/stage/Stage.tsx]
---

## 読むもの

docs/04-town-and-market.md の6とT-045の報告。

## 出来上がりの条件

- 公開前の審査で拒否された作品は拠点に残し、発表できない。
- ADVでは理由を簡潔に伝え、次の物語へ進める。
- 検査部品を通したサーバー試験で公開できないことを確かめる。

## 報告
