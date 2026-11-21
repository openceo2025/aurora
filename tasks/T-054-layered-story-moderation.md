---
id: T-054
title: ADVで一般安全審査と作品審査を組み合わせる
model: gpt
wave: 2
status: in_progress
deps: [T-053]
owns: [apps/server/src/providers/safety-moderation.ts, apps/server/src/providers/live-moderation.ts, apps/server/src/providers/live-moderation.test.ts, apps/server/src/providers/README.md, apps/server/src/projects/story-startup.ts, apps/server/src/projects/story-startup.test.ts, docs/setup/local.md, .env.example]
---

## 読むもの

T-052とT-053の報告、docs/providers.md の7。

## 出来上がりの条件

- 通常起動と接続評価で両方の審査を経る。
- 安全審査が拒否、未判定、失敗なら作品審査へ送らず許可しない。
- 模擬通信で確認し、外部APIは呼ばない。

## 報告
