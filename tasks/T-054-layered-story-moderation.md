---
id: T-054
title: ADVで一般安全審査と作品審査を組み合わせる
model: gpt
wave: 2
status: done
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

- ADV通常起動と評価コマンドで、OpenAIの一般安全審査を先に行い、許可された資料だけをDeepInfraの作品審査へ送る。OpenAIの鍵を有効化の必須項目にした。
- 正常な制作、上流の拒否と通信失敗、評価の差分を模擬応答で確認し、全体検査を通過した。
- 実サービスの処理地域と審査精度は利用環境で確認が必要。外部API・公開・課金は行っていない。
