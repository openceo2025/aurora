---
id: T-075
title: 港町をひとつの操作画面に作り直す
model: gpt
wave: 4
status: in_progress
deps: [T-074]
owns: [apps/web/src/app/**, apps/web/src/features/world/**, apps/web/public/world/**, apps/web/scripts/world/**, docs/01-product.md, docs/03-ceo.md, docs/04-town-and-market.md, docs/08-quality-bar.md, docs/setup/local.md]
---

## 目的

オーナーの11月29日の指示。Auroraの普通の入口を、上下左右を見渡して人や建物を直接押せるドット絵の街に統合する。外部AIの契約前に実際に遊べること。

## 読むもの

AGENTS.md、docs/01-product.md、docs/03-ceo.md、docs/04-town-and-market.md、docs/06-economy.md、docs/08-quality-bar.md、OpenCEOのADR 0053（操作の参照のみ）。

## 出来上がりの条件

- 主人公や入口の二択を廃し、広い街・書店の店内・会社をつなぐ。タップとドラッグを区別する。
- 社員を押して立ち絵と制作相談を開く。作品の内容は利用者が決め、実際に残したものを本棚から読み返せる。
- 仕事の節目には次の機能を提案。複数の空き地にゲーム内コインで別々の会社を建て、会社・成果物・残高を再開後も保持する。
- 初回表示、地図のスクロール、店内、会社設立、再開をPCとスマホ幅で確かめる。外部接続なしの試しの部屋を用意する。

## 報告
