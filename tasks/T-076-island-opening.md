---
id: T-076
title: 三つの航海記録と島の開業・復興を作る
model: gpt
wave: 4
status: done
deps: [T-075]
owns: [apps/web/src/features/world/**, apps/web/src/app/**, apps/web/src/features/story/**, apps/web/src/features/home/HomeScene.tsx, apps/web/src/lab/launch-cast.ts, packages/core/src/director/prompt.ts, packages/core/src/director/director.test.ts, apps/web/public/world/**, apps/web/scripts/world/**, packages/contracts/src/**, apps/server/src/director/**, README.md, docs/01-product.md, docs/setup/local.md]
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

- 変更した場所は、街の入口・保存と試験（`apps/web/src/features/world`、`apps/web/src/app`）、既存の標準立ち絵を参照する画面、会話の固定指示（`packages/contracts/src/player-address.ts`、`packages/core/src/director`）、同梱美術と制作記録、製品文書・起動案内。
- 三つの航海記録をIndexedDBの別のキーに保存する。新しい記録では名前、到着、相棒の選択、開業までの各段階を保存する。旧形式の街はファイル1に移し、作品・会社・残高を保って再開する。書込みと消去は同一トランザクション内で記録の世代を照合する。
- 女性の相棒を澪、男性の相棒をカイとした。店主・律を含めて六人の標準立ち絵を新作にした。個人が登録した画像は引き続き選べる。
- 復興の節目は初刊行、二社目、三社目の設立とした。地図と案内図の両方が実績に合わせて変わる。プレイヤー名はファイルに一つあり、港の会話で共用する。AI会話組み立て部にも呼称を固定する指示を追加した。
- 確認は通常の `corepack pnpm run gate` と、デスクトップ幅・スマホ幅のChromeによる港のPlaywright試験。新規・再開・消去、両相棒、旧版記録の移行、別タブからの同時刊行、復興と案内図を検査した。
- 港はブラウザ内で動作する。実機スマホと契約先AIによる会話は未試験。制作時に内蔵の画像生成を使用した。本番配置、決済、外部への公開は行っていない。
