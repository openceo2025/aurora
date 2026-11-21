---
id: T-044
title: 物語の選択と公開前の検査範囲を守る
model: gpt
wave: 2
status: in_progress
deps: [T-043]
owns: [apps/server/src/projects/generate.ts, apps/server/src/projects/generate.test.ts]
---

## 読むもの

T-043の報告、docs/02-oshi.md の4、apps/server/src/gateway/requests.ts。

## 出来上がりの条件

- 構想が長くても、利用者の言葉と回答を壊れていないJSONで本文生成へ渡す。
- 検査対象の本文が上限を超えた場合、途中までの検査で作品を通さない。

## 報告
