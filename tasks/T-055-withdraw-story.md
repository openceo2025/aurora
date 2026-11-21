---
id: T-055
title: 発表済みの物語を拠点へ戻す
model: gpt
wave: 2
status: done
deps: [T-054]
owns: [apps/server/src/projects/commands.ts, apps/server/src/projects/projects.test.ts, apps/web/src/features/story/Story.tsx, apps/web/src/stage/Stage.tsx]
---

## 読むもの

docs/04-town-and-market.md の6、T-046とT-054の報告、work.withdrawn の画面処理。

## 出来上がりの条件

- 発表済みの作品を本人だけが取り下げられ、同じ操作を繰り返しても重複イベントを出さない。
- 本文とそれまでの売れ行きは残し、市場と公開の情報を外す。
- ADVから操作できる。

## 報告

- ADVの発表取り下げを追加した。本文と集計は残し、会場と公開情報を外す。市場で未配信の反応予約を同じ取引で取り消す。
- Chromeで発表、取り下げ、再読み込み後の本文閲覧を確認した。サーバー試験で他人の操作、再送時の重複防止、未配信分だけの取り消しを確認した。
- 外部API、外部公開、課金は行っていない。通常の公開URLの配信は別タスクに残した。
