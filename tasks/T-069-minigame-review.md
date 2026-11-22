---
id: T-069
title: 発表したミニゲームにも内容を読んだ評を届ける
model: gpt
wave: 3
status: done
deps: [T-062, T-065, T-068]
owns: [apps/server/src/market/reviews.ts, apps/server/src/market/reviews.test.ts, apps/server/src/projects/story-startup.test.ts, apps/web/src/features/town/Town.tsx, docs/setup/local.md]
---

## 読むもの

docs/04-town-and-market.md の3、docs/05-catalogue.md の2、T-062、T-065、T-068の報告。

## 出来上がりの条件

- ミニゲームを発表すると、手がかり・選択肢・結果から良い点と次への提案を出す。
- 実AI用は既存の予算と審査に通し、同じ作品の再発表で重複しない。動作・見た目は評の対象外と明示する。
- 鍵なしの試用では、試用だと分かる評を返す。既存の診断・物語の評と、失敗時に公開を続ける動作を保つ。

## 報告

- ミニゲームを評の対象に加え、目的・手がかり・選択肢などの文章を既存の関門へ渡す。試用では再挑戦に結びつく簡易評を用意し、会場で操作と見た目が評価されていないことを表示する。作品を開いたまま評を読み直せる。
- 模擬通信で温室の文章が送られ、スタイルが送られないこと、再発表で二重評価しないこと、診断・物語と失敗時の公開維持を確認。Chromeの390×844で灯台を発表し、作者にだけ試用の評と補足が見えることを確かめた。
- 置いた仮定。新たな発表と明示した再発表を対象にする。公開済み作品の一括再評価は行わない。
- `corepack pnpm run gate` 全段通過。別環境の既存試験3件はスキップ。外部AI接続・支払い・公開操作はなし。
