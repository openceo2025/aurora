---
id: T-067
title: 箱庭の事務所に街から制作担当を招く
model: gpt
wave: 3
status: done
deps: [T-035, T-064, T-065, T-066]
owns: [apps/server/src/homes/**, apps/server/src/projects/**, apps/web/src/features/office/**, apps/web/src/features/town/**, apps/web/src/diorama/Office.tsx, apps/web/src/diorama/engine.ts, apps/web/src/diorama/renderer.ts, apps/web/src/lab/ui/index.tsx, content/fronts/ceo/hiring.json, docs/setup/local.md]
---

## 読むもの

docs/03-ceo.md の5〜9、docs/04-town-and-market.md の2、docs/06-economy.md の5、docs/08-quality-bar.md、T-034、T-061、T-065。

## 出来上がりの条件

- 箱庭の派遣会社通りで標準の候補3人の得意事を読み、所持コインと費用を確認して雇える。雇用後も秘書はそのまま。
- 同じ候補の再送は二重に雇わず二重に引かない。本人の事務所、残高、同意、候補をサーバーで確かめ、台帳・人物・出来事を同じ取引にする。
- 雇った人物が箱庭に入り、診断やミニゲームの担当として選べる。選んだ人物の作業は実際の進捗イベントに合わせて動く。
- 標準のAIを使い、外部への追加接続や支払いを必要としない。「支える」の仲間と上位の派遣元は別の開発とする。

## 報告

- 箱庭の派遣会社通りに、標準のAIを使う制作担当の候補3人と、所持・雇用後のコインを表示した。雇用は既存の命令・台帳で処理し、雇った人物を持ち場に出して、秘書と区別して名前を表示する。依頼で制作担当を選べる。
- Chromeの390×844で残高不足、費用の確認、雇用、事務所への再入室、担当を指定したミニゲームの完成を確認。作品の担当と実際の進捗イベントの人物IDの一致を調べた。HTTP試験で別人とADV拠点の拒否、同意、同一候補の再送、残高境界とコインの一度だけの支出を確認した。`/lab/ui` の「制作担当の候補」で見本を開ける。
- 置いた仮定。雇用1人300コイン。人物の名前・口調は候補データで決まり、ドット絵は既存の箱庭素材を使う。上位のAIは未接続。複数の仕事を預ける画面は次のタスク。
- `corepack pnpm run gate` 全段通過。別環境の既存試験3件はスキップ。外部接続・支払い・公開操作はなし。
