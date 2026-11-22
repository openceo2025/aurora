---
id: T-065
title: 箱庭でミニゲームを企画して街に出す
model: gpt
wave: 2
status: in_progress
deps: [T-059, T-061, T-063, T-064]
owns: [apps/server/src/projects/**, apps/web/src/features/office/**, apps/web/src/features/town/**, apps/web/src/diorama/Office.tsx, apps/web/src/lab/ui/index.tsx, content/recipes/**, packages/content/src/**, docs/setup/local.md]
---

## 読むもの

docs/03-ceo.md の5と6、docs/05-catalogue.md の2と6、docs/recipes.md、docs/08-quality-bar.md、T-059、T-061、T-063。

## 出来上がりの条件

- 仕事の相談で診断とミニゲームから選べる。作る種類、依頼内容、必要なエネルギーが確認できる。
- 小さな謎解きを完成させ、自分で遊び、必要ならゲームセンターに出せる。街での閲覧、拍手、評は既存の仕組みにつなぐ。
- 公開ページは既存の検査とサンドボックスを通す。既存の診断は引き続き制作・発表・閲覧できる。
- 外部接続なしで遊べる見本で、失敗、成功、再挑戦の流れを確かめる。

## 報告
