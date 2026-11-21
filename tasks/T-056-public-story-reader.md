---
id: T-056
title: 発表した物語を作品用URLで読めるようにする
model: gpt
wave: 2
status: done
deps: [T-055]
owns: [apps/server/src/projects/**, apps/web/src/stage/WorkDetails.tsx, .env.example, docs/setup/local.md]
---

## 読むもの

T-017とT-055、docs/04-town-and-market.md の公開ページ、apps/server/src/projects/story-runtime.ts。

## 出来上がりの条件

- 作品用の別オリジンを設定した場合、発表で作品URLができ、そのURLでログインなしに本文を読める。
- 非公開、拒否、取り下げ済みの本文は作品用URLから配信しない。
- 文章を安全に表示し、ADVの作品からリンクを開ける。外部公開は行わず試験する。

## 報告

- 作品用HTTPSホストを指定した場合に、発表した物語にURLを付け、ADVから開けるようにした。配信は公開状態と保存された公開URLを照合し、本文をエスケープして返す。
- 模擬接続の通し試験で、発表前と取り下げ後の404、ログインなしの閲覧、本体ホストでの404、キャッシュ無効、HTMLの無害化を確認。全体検査を通過した。
- 設定導入前の発表作は取り下げと再発表でURLを得る。作品カード画像、外部ホストの設定、実際の公開は残した。外部API・課金は行っていない。
