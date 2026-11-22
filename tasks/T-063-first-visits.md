---
id: T-063
title: 本編で最初の出会いと初発表の台本を出す
model: gpt
wave: 2
status: in_progress
deps: [T-010, T-026, T-061, T-062]
owns: [apps/server/migrations/0100_home_scenes.sql, apps/server/src/projects/**, apps/web/src/features/home/**, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/features/story/Story.tsx, apps/web/src/diorama/Office.tsx, docs/setup/local.md]
---

## 読むもの

docs/02-oshi.md の4と6、docs/03-ceo.md の5と6、docs/11-engagement.md の5、両入口の最初の5分の台本、T-010、T-026。

## 出来上がりの条件

- 最初の入室で、選んだ人物が名乗り、いまの作品づくりの範囲に合う会話をする。台詞に合わせて表情が変わる。
- ADVは一緒に物語を作ることを誘う。箱庭は何をするかを相談し、診断を作るか街を見るかを選べる。
- 初めて街に発表したあと、拠点へ戻ると固定の短い場面がある。読み終わった場面を同じ拠点で繰り返さない。
- 作品と過去データを保ち、場面の記録は本人だけが読み書きする。

## 報告
