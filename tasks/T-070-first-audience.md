---
id: T-070
title: 最初の拍手と売上が届いた場面を本編で出す
model: gpt
wave: 3
status: done
deps: [T-063, T-064, T-066, T-069]
owns: [apps/server/migrations/0130_first_audience_scene.sql, apps/server/src/projects/**, apps/web/src/features/home/HomeScene.tsx, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/lab/ui/index.tsx, docs/setup/local.md]
---

## 読むもの

docs/02-oshi.md の5と6、docs/03-ceo.md の5と6、docs/11-engagement.md の5、T-063、T-064、T-066。

## 出来上がりの条件

- ADVは発表後、はじめて拍手が届いた作品を推しと振り返る。利用者とAI住民のどちらから届いたか分かる。
- 箱庭は発表後、最初に売れた作品と当時得たコインを秘書から聞ける。
- 実際の出来事に基づき、読了後は同じ拠点で繰り返さない。発表の取り下げ、反応なし、読了の再送、両入口と別人の境界を確認する。
- 初対面・初発表・翌日の報告を保つ。

## 報告

- 拍手と購入の記録を本人の公開作品から読み、ADVは反応の送り手が利用者かAI住民かを、箱庭は最初の購入で入ったコインを伝える。読了は既存の拠点の場面記録に保存する。
- HTTP試験で反応なし、取り下げ、別人、読了の再送と翌日の報告を確認した。Chromeの390×844で、利用者の拍手が届いたADVと、AI住民の購入があった事務所を開き、題名と反応、読み終えて再表示しないことを確かめた。`/lab/ui` の「はじめての反応」で部品を試せる。
- 置いた仮定。反応があった現在公開中の作品を対象にし、初発表と前日の未読報告を優先する。既存の表情素材を使い、節目の一枚絵と通知は別の作業。
- `corepack pnpm run gate` 全段通過。別環境の既存試験3件はスキップ。外部接続・支払い・公開操作はなし。
