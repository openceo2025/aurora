---
id: T-068
title: 箱庭で複数の担当に仕事を預け、結果を一覧で確認する
model: gpt
wave: 3
status: in_progress
deps: [T-065, T-067]
owns: [apps/server/src/projects/**, apps/web/src/features/office/**, apps/web/src/diorama/Office.tsx, apps/web/src/lab/ui/index.tsx, docs/setup/local.md]
---

## 読むもの

docs/03-ceo.md の6と8、docs/07-architecture.md の制作と出来事、docs/08-quality-bar.md、T-012、T-065、T-067。

## 出来上がりの条件

- 箱庭で進行中でも、空いている担当に別の仕事を依頼できる。同じ担当の重複をサーバーで拒み、拒んだ依頼ではエネルギーを引かない。
- 進行中の件名・担当・工程が分かる。各作品を個別に開いて試せて、見ている作品だけを発表できる。古い完成品も開ける。
- 既存の生成キューと原価制限を通す。二つの依頼が混同されず、既存の単独制作と発表も動く。

## 報告
