---
id: T-058
title: ADVから作品の公開URLを共有する
model: gpt
wave: 2
status: done
deps: [T-057]
owns: [apps/web/src/stage/WorkDetails.tsx, apps/web/src/stage/WorkDetails.test.tsx, apps/web/src/stage/stage.css]
---

## 読むもの

T-056とT-057、docs/04-town-and-market.md の5、docs/08-quality-bar.md。

## 出来上がりの条件

- 発表済みの作品から公開URLをコピーできる。
- 自動でコピーできない端末ではURLを手動でコピーできる。
- 取り下げた作品やURL未設定の作品から共有操作が出ない。

## 報告

- 作品詳細と作品棚の共通表示に、発表済み作品の公開URLをコピーする操作を追加した。失敗時は選択できるURLを表示する。
- 単体試験3件と全体検査を通過。Chromeの390×844で発表後のクリップボード、コピー失敗時のURL選択、取り下げ後に操作が消えることを確認した。
- 現地の公開ホストやSNSの表示は未検証。外部API、公開、送信、課金は行っていない。
- 取り込み後の差分確認で共有欄のCSSに重複が見つかったため、既存の制作中プレビューの指定を復元した。修正後の全体検査も通過した。
