---
id: T-075
title: 港町をひとつの操作画面に作り直す
model: gpt
wave: 4
status: done
deps: [T-074]
owns: [README.md, docs/02-oshi.md, docs/09-plan.md, apps/web/src/app/**, apps/web/src/features/world/**, apps/web/public/world/**, apps/web/scripts/world/**, docs/01-product.md, docs/harbour-service-plan.md, docs/03-ceo.md, docs/04-town-and-market.md, docs/08-quality-bar.md, docs/setup/local.md]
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

- 通常の入口・旧入口へのリンク・試しの部屋を汐灯港につないだ。港、パノラマ室内、増築できる3社、社員4種と書店員を配信物に同梱。操作、美術、保存、試験は `apps/web/src/features/world` と `apps/web/public/world`。美術の制作指示は `apps/web/scripts/world/art-direction.md`。
- 書店と会社では棚・机・人が別々に反応する。利用者が企画・原稿・謎の答えを決める。口調、独自の立ち絵、名前、相談時の一言、好みを変更できる。1件目の企画で制作道具、最初の刊行と別会社の設立で資料棚を提案する。
- 設立費、刊行祝い、資料棚の額はローカル試遊の仮設定。会社、企画、作品の版、コイン履歴を同じブラウザのIndexedDBに保存する。READMEと設計文書の二つの入口・移動・試用の記述を更新した。契約後の認証・決済・推論・実行・保存は `docs/harbour-service-plan.md` にまとめた。
- `corepack pnpm run gate` 全段通過。通常試験は431件成功、サーバーの既存の条件付き試験3件スキップ。Chromeで1366×850と390×844。地図のドラッグとタッチ、入店、立ち絵の持込み、原稿の刊行、謎の答え合わせ、二社目の建設、資料保存、再訪を各5回完走。二つのタブから同じ本を同時刊行しても祝いが一回になることを両サイズで確認。4社までの購入、残高不足、旧稿は状態遷移の試験でも確認した。
- 前提はDeepInfra契約前に世界と操作を見られること。端末保存の企画と刊行を提供し、外部モデルの文章生成、オンライン同期、本番のGoogle・Stripe、端末実機での性能は今後の確認事項。開発時に内蔵の画像生成と公開仕様の閲覧を使用。サービスからの外部推論、実決済、メール、VPS配置、公開は行っていない。OpenCEOは操作の調査に限った。
