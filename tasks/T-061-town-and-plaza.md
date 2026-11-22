---
id: T-061
title: 両方の拠点から街へ出て発表作品を見られるようにする
model: gpt
wave: 2
status: in_progress
deps: [T-035, T-056, T-060]
owns: [apps/server/src/projects/**, apps/web/src/app/AppRoutes.tsx, apps/web/src/features/town/**, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/features/story/Story.tsx, docs/setup/local.md]
---

## 読むもの

docs/04-town-and-market.md、docs/08-quality-bar.md、T-042、T-056、T-060。

## 出来上がりの条件

- 「支える」と「率いる」から街へ出て、広場、書店、ゲームセンター、スタジオ通り、派遣会社通りを開き、出発した拠点に戻れる。
- 広場で物語と診断の発表作を一緒に見つけ、別の利用者も作品を読んだり遊んだりできる。未発表・取り下げ・拒否した作品は一覧と共有画面に出ない。
- 会場で届いた反応は人とAI住民に分け、現状の反応と作品の中身を読んだ評を混同しない。
- 街の施設一覧は場所・スタジオ・派遣会社のデータを使う。既存の作品棚とゲームセンターの経路も維持する。

## 報告
