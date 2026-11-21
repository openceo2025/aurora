---
id: T-050
title: ADVで制作前に価格を確認する
model: gpt
wave: 2
status: done
deps: [T-049]
owns: [packages/contracts/src/world.ts, packages/contracts/src/commands.ts, apps/server/src/projects/commands.ts, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/story-startup.test.ts, apps/web/src/features/story/Story.tsx]
---

## 読むもの

docs/06-economy.md の2、T-049の報告。

## 出来上がりの条件

- 制作入力で、サーバーから取得した価格を送信前に表示する。
- 表示価格と予約額がずれた場合は制作を始めず、残高が足りない場合は理由を伝える。
- 価格が追加される前のスナップショットと命令を読み取れる。

## 報告

- サーバーが使う価格を拠点の情報に含め、ADVで送信前に表示する。古いスナップショット、旧クライアントの命令に対応するため価格に関わる新しい項目は任意とした。
- 予定価格が違う依頼は制作も予約も行わず、再読み込みを案内する。残高不足はその理由を返す。
- Chromeで2Eの表示、価格を含む依頼、本文の完成を確認。サーバー試験で価格違いを拒否し、残高が変わらないことを確認。全体検査を通過した。外部APIと課金は行っていない。
