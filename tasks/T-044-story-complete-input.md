---
id: T-044
title: 物語の選択と公開前の検査範囲を守る
model: gpt
wave: 2
status: done
deps: [T-043]
owns: [apps/server/src/projects/generate.ts, apps/server/src/projects/generate.test.ts]
---

## 読むもの

T-043の報告、docs/02-oshi.md の4、apps/server/src/gateway/requests.ts。

## 出来上がりの条件

- 構想が長くても、利用者の言葉と回答を壊れていないJSONで本文生成へ渡す。
- 検査対象の本文が上限を超えた場合、途中までの検査で作品を通さない。

## 報告

- 制作の依頼と公開前の検査対象の組み立てを直し、回帰試験2件を追加した。
- 資料が長いときは構想と品目を合わせた先頭4,000文字を抜粋にする。利用者の言葉と選択はJSONの別項目として保持する。
- 検査の上限は既存の20,000文字を使用する。上限超過は制作の失敗として処理し、作品を完成扱いにしない。
- サーバーの回帰試験と全体検査を通過した。外部API、公開、課金は行っていない。
