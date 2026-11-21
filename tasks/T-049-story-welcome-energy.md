---
id: T-049
title: ADVの初回エネルギーを同意と台帳につなぐ
model: gpt
wave: 2
status: in_progress
deps: [T-048]
owns: [apps/server/src/users/accept.ts, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/story-startup.ts, apps/server/src/projects/story-startup.test.ts, docs/setup/local.md]
---

## 読むもの

docs/06-economy.md の3、T-048の報告、台帳の初回付与。

## 出来上がりの条件

- 通常起動のADVでは同意後に、経済設定どおり初回の贈り物を一度だけ付与する。
- 同意済みの既存利用者にも対応し、すでに受け取った利用者や同意し直す利用者に再付与しない。
- 残高を手で作らずに初回の物語を制作できることを、提供元を模擬して確認する。

## 報告
