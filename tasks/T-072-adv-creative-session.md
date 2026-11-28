---
id: T-072
title: 二人のつくり手と七ジャンルから始めるADV
model: gpt
wave: 4
status: done
deps: [T-033, T-050, T-058, T-062, T-063, T-070]
owns: [docs/01-product.md, docs/02-oshi.md, docs/04-town-and-market.md, docs/08-quality-bar.md, docs/09-plan.md, docs/setup/local.md, content/economy.json, packages/content/src/content.test.ts, content/recipes/**, content/fronts/oshi/**, apps/server/src/homes/**, packages/core/src/recipes/**, apps/server/src/projects/**, apps/server/src/market/reviews.ts, packages/contracts/src/commands.ts, packages/contracts/src/events.ts, packages/contracts/src/world.ts, packages/contracts/src/index.ts, packages/contracts/src/atelier.ts, apps/web/src/app/**, apps/web/src/net/reduce.ts, apps/web/src/features/home/**, apps/web/src/features/story/**, apps/web/src/features/town/**, apps/web/src/lab/ui/**, apps/web/src/stage/**, tasks/T-073-adv-visual-media.md]
---

## 読むもの

- docs/01-product.md の4〜6、docs/02-oshi.md、docs/04-town-and-market.md の2〜5、docs/08-quality-bar.md、docs/09-plan.md。
- T-012、T-059、T-062、T-063、T-071。

## 出来上がりの条件

- H14・G12を先に選び、異なる導入の台詞と表情を通して物語、マンガ、絵本、映像、アニメ、ゲーム、Web・アプリを選べる。次の台詞と相談は選択に反応する。おまかせで進める。
- 進行の骨格とキャラクターのふるまいをサーバーで持ち、ジャンルと利用者の言葉を実際の制作指示へ渡す。発表や評価を、出来事より先に言わせない。
- 完成品を開き、ゲーム内へ発表し、届いた評を読める。外への公開は作品ごとの独立した選択にする。既存作品と箱庭の制作を保つ。
- 現行の提供元で作れる品目と、画像・映像の制作接続が必要な品目を明記する。未接続の品目でも相談まで触れ、見本や草案を完成品と呼ばない。媒体の残りは後続票に記す。
- 試しの部屋とオフライン試験で二人と七ジャンルの到達、入力と作品への反映、公開の境目を確かめる。

## 報告

- H14・G12の本編の導入を別々に書いた。人物を選んだあとに七ジャンルを選び、その人の問いに答える。同じ端末では導入の位置と制作前の相談を再開できる。既存の物語、事務所とその仕事は読める。
- サーバーの `content/fronts/oshi/atelier/system.md` と工程ごとの指示を接続した。選択、本人の素材、構想、作品がつながる。ゲーム内発表から評を読み、作品用オリジンがある環境では持ち主の別操作で外部向けURLを出す。取り下げるとURLからも読めなくなる。
- ADVの会場は書店の表紙とゲーム台に整え、作品をその場で開く。コマや映像の媒体と会場の追加作画はT-073。マンガ・絵本・映像・アニメは本票でジャンル選択と相談まで。物語・ゲーム・Web作品は既存の文章と隔離HTMLの接続を利用。ローカルの模擬生成は試遊用と表示する。
- `visual-novel` の分岐と再開の考え方、`game-ui-frontend` の舞台を隠さない配置、読みやすい会話と状態に応じた主操作を参照した。新しい制作エンジンと実行時の依存は追加なし。
- ゲート全段通過。Chromeの390×844でH14との導入、七つの選択肢、相談の再開、ゲームの試遊、ゲーム内発表、評、対象会場での再生、次のWeb作品の操作を確認。API試験で両人物の導入・制作への入力の伝達・評価前と他人の公開拒否・明示公開・取り下げを確認。`/lab/ui` の「ADVのジャンル相談」から会話部分を確認できる。
- 置いた仮定。小さい三品目は各2E、書店・ゲームセンター・道具屋に出す。外部向けページは既存の別オリジンを使う。評の公開経路は既存の環境設定に従う。実AIの作品品質、四つの視覚媒体、スマホ実機とVPSは未検証。外部AIの呼び出し、支払い、VPS配置、公開操作はなし。
