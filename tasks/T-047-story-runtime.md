---
id: T-047
title: ADV制作のサーバー構成を通常起動でも使える形にする
model: gpt
wave: 2
status: in_progress
deps: [T-046]
owns: [apps/server/src/projects/local-preview.ts, apps/server/src/projects/story-runtime.ts]
---

## 読むもの

T-040とT-046の報告、apps/server/src/app.ts。

## 出来上がりの条件

- 制作、街の反応、作品棚、認証済みの本文配信を、接続部品を受け取る共通の起動関数に移す。
- ローカル試用専用の認証と利用者への付与を共通関数から外し、試用の動作を保つ。

## 報告
