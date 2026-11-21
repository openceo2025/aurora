---
id: T-046
title: 公開審査で止まった作品を拠点で読めるようにする
model: gpt
wave: 2
status: done
deps: [T-045]
owns: [apps/server/src/projects/index.ts, apps/server/src/projects/projects.test.ts, apps/web/src/features/story/Story.tsx, apps/web/src/stage/Stage.tsx]
---

## 読むもの

docs/04-town-and-market.md の6とT-045の報告。

## 出来上がりの条件

- 公開前の審査で拒否された作品は拠点に残し、発表できない。
- ADVでは理由を簡潔に伝え、次の物語へ進める。
- 検査部品を通したサーバー試験で公開できないことを確かめる。

## 報告

- 公開前の明示的な拒否を受けた作品の本文を、拠点にだけ残す。予約したエネルギーは返し、街への発表は拒否する。
- ADVに検査結果を表示し、作品を開く操作と次の物語へ進む操作を残した。
- サーバー試験で審査部品からの拒否、本文の保持、発表の拒否、返還を確認した。全体検査を通過した。ブラウザーでの個別操作、外部API、公開、課金は実施していない。
