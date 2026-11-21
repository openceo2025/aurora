---
id: T-035
title: ログイン後に入口と人物を選ぶ
model: gpt
wave: 2
status: in_progress
deps: [T-034]
owns: [apps/web/src/app/AppRoutes.tsx, apps/web/src/features/entry/Entry.tsx, apps/web/src/features/home/**]
---

## 目的

ログイン後、ADVの部屋または箱庭の事務所を開き、最初の人物を選べる画面を作る。事務所ではあとから秘書を交代できる。

## 読むもの

- [製品企画](../docs/01-product.md) の4、[品質](../docs/08-quality-bar.md) の2、T-033とT-034の報告。

## 出来上がりの条件

- ログイン・同意済みの利用者が入口を選べる。作った拠点は再訪で読め、別の入口をあとから追加できる。
- 初版の人物をサーバーと同じ一覧から表示し、事務所で秘書を交代できる。拠点と任命はサーバーの写しを使う。
- 最初の人物選択から実制作までの接続は別の票。手元では試しの部屋で制作を体験できる。

## 報告
