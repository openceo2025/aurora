---
id: T-076
title: 三つの航海記録と島の開業・復興を作る
model: gpt
wave: 4
status: in_progress
deps: [T-075]
owns: [apps/web/src/features/world/**, apps/web/src/app/**, apps/web/src/features/story/**, apps/web/public/world/**, apps/web/scripts/world/**, packages/contracts/src/**, apps/server/src/director/**, README.md, docs/01-product.md, docs/setup/local.md]
---

## 目的

汐灯港を三つのファイルから始めるゲームにする。港の人物を同じ世界観の新しい立ち絵に置き換え、島の復興を進行に結び付ける。

## 読むもの

AGENTS.md、docs/01-product.md、docs/08-quality-bar.md、T-075、港の保存・相談・地図と既存の呼称用プロンプト。

## 出来上がりの条件

- 三つのファイルで新規・続き・選択した記録の消去ができる。旧データを移し、別タブや消去・作り直しの後に古い街を書き戻さない。
- 新規に名前を決め、島に若者が戻らない事情を律から聞く。男女どちらかの相棒を選び、一緒に会社に名をつけて設立する。会話と固定の呼称指示にプレイヤー名が反映される。
- 港で使う標準立ち絵を港の絵柄で新作に統一。地形と当たり判定を保ち、荒廃・復興途中・復興後を実績で切り替える。
- PC幅とスマホ幅のブラウザ、既存の通常検査で確認する。

## 報告
