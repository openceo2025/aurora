---
id: T-056
title: 発表した物語を作品用URLで読めるようにする
model: gpt
wave: 2
status: in_progress
deps: [T-055]
owns: [apps/server/src/projects/**, apps/web/src/stage/WorkDetails.tsx, .env.example, docs/setup/local.md]
---

## 読むもの

T-017とT-055、docs/04-town-and-market.md の公開ページ、apps/server/src/projects/story-runtime.ts。

## 出来上がりの条件

- 作品用の別オリジンを設定した場合、発表で作品URLができ、そのURLでログインなしに本文を読める。
- 非公開、拒否、取り下げ済みの本文は作品用URLから配信しない。
- 文章を安全に表示し、ADVの作品からリンクを開ける。外部公開は行わず試験する。

## 報告
