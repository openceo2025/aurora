---
id: T-063
title: 本編で最初の出会いと初発表の台本を出す
model: gpt
wave: 2
status: done
deps: [T-010, T-026, T-061, T-062]
owns: [apps/server/migrations/0100_home_scenes.sql, apps/server/src/projects/**, apps/server/src/auth/entry.test.ts, apps/web/src/features/home/**, apps/web/src/features/office/OfficeHome.tsx, apps/web/src/features/story/Story.tsx, apps/web/src/diorama/Office.tsx, apps/web/src/lab/ui/index.tsx, docs/setup/local.md]
---

## 読むもの

docs/02-oshi.md の4と6、docs/03-ceo.md の5と6、docs/11-engagement.md の5、両入口の最初の5分の台本、T-010、T-026。

## 出来上がりの条件

- 最初の入室で、選んだ人物が名乗り、いまの作品づくりの範囲に合う会話をする。台詞に合わせて表情が変わる。
- ADVは一緒に物語を作ることを誘う。箱庭は何をするかを相談し、診断を作るか街を見るかを選べる。
- 初めて街に発表したあと、拠点へ戻ると固定の短い場面がある。読み終わった場面を同じ拠点で繰り返さない。
- 作品と過去データを保ち、場面の記録は本人だけが読み書きする。

## 報告

- 変更箇所。拠点の場面を返す経路と場面を終えた記録、ADVと箱庭で使う顔つきの会話、箱庭の仕事相談を追加した。街に初めて作品を出したことは既存の発表イベントから読み取る。
- 確かめ方。Chromeの390×844で、G12の挨拶から物語の入力、H14の挨拶で選んだ呼び方の保存、仕事相談から街へ行く流れ、両方の発表後に街から戻ったときの会話と再表示されないことを確認。表情はADVの挨拶で4種、箱庭の挨拶で3種、初発表で各2種に切り替わった。API試験では発表前の到達、取り下げ後の履歴、重複、別人の読み書きを確かめた。サーバーなしなら `/lab/ui` の「初回の挨拶」で会話部品を開ける。
- 置いた仮定。台本の挨拶と呼び方を使い、制作の誘いは今回作れる品目に合わせた。場面の記録がない既存の拠点も、初回は挨拶から始まる。音声と初発表以降の固定シナリオは別の開発。
- `corepack pnpm run gate` は全段通過。別途環境を必要とする既存の試験3件はスキップ。外に出る操作はなし。
