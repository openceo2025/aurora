---
id: T-041
title: ADVで作品の発表結果と住民の反応を読み返す
model: gpt
wave: 2
status: done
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

- 発表済み作品の結果を本文と同じ画面に追加した。直近50件までの反応を、ローカル試用サーバーの所有者専用経路から取得する。配信と履歴にある同一の反応をまとめた。ChromeでG12の物語を発表し、最初の閲覧後に再読み込みして履歴を確認。その後の拍手と購入も重複なく表示された。他利用者は404。重複の試験と全体ゲート通過。
