---
id: T-058
title: ADVから作品の公開URLを共有する
model: gpt
wave: 2
status: in_progress
deps: [T-057]
owns: [apps/web/src/stage/WorkDetails.tsx, apps/web/src/stage/WorkDetails.test.tsx, apps/web/src/stage/stage.css]
---

## 読むもの

T-056とT-057、docs/04-town-and-market.md の5、docs/08-quality-bar.md。

## 出来上がりの条件

- 発表済みの作品から公開URLをコピーできる。
- 自動でコピーできない端末ではURLを手動でコピーできる。
- 取り下げた作品やURL未設定の作品から共有操作が出ない。

## 報告
