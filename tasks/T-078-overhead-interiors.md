---
id: T-078
title: 港の建物を縦画面向けの俯瞰の部屋にする
model: gpt
wave: 4
status: in_progress
deps: [T-077]
owns: [apps/web/src/features/world/**, apps/web/public/world/**, apps/web/scripts/world/**, docs/01-product.md, README.md]
---

## 目的

汐灯港の室内を平行投影のゲームマップとして歩けるようにする。縦画面で床・入口・家具を一緒に見渡せるようにする。

## 読むもの

AGENTS.md、T-077、docs/01-product.md、docs/08-quality-bar.md、港の建物・設備・社員の歩行・ブラウザ試験。

## 出来上がりの条件

- 最初の制作会社、運河西、波止場、丘の会社、灯台書房にそれぞれの俯瞰内観がある。街の建物と既存の保存データから入れる。
- 部屋の絵・寸法・歩行範囲・入口・設備の位置はデータで表し、社員・家具を共通の縮尺で配置する。家具や壁を横切らない。社員を呼ぶと正面で停止する。
- スマホ縦画面を優先して見切れと重なりを検査する。設備の取得・使用、会話、退出、既存の試験を確かめる。

## 報告
