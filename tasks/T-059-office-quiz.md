---
id: T-059
title: 箱庭の秘書に診断の制作を任せる
model: gpt
wave: 2
status: in_progress
deps: [T-012, T-035, T-054]
owns: [apps/server/src/projects/**, apps/web/src/app/AppRoutes.tsx, apps/web/src/features/home/Home.tsx, apps/web/src/features/office/**, apps/web/src/diorama/Office.tsx, docs/setup/local.md, .env.example]
---

## 読むもの

docs/03-ceo.md、docs/05-catalogue.md の6、docs/08-quality-bar.md、T-012、T-035、T-054。

## 出来上がりの条件

- アカウントの「率いる」の事務所で、選んだ秘書に自由文で診断を依頼できる。サーバーの制作の出来事を事務所で見せる。
- 出来上がった診断をその場で遊び、ゲームセンターに発表できる。読み直しても作品と発表状態が残る。
- 診断は検査を通った作品だけを隔離して表示する。ADVの制作と公開はそのまま使える。
- 鍵なしのローカル試用では依頼を反映した試験用の診断を作る。実接続は明示的に有効にした環境で使う。

## 報告
