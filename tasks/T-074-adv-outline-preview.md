---
id: T-074
title: ADVの制作途中の構想を本人が読めるようにする
model: gpt
wave: 4
status: done
deps: [T-072]
owns: [apps/server/src/projects/story-runtime.ts, apps/server/src/projects/atelier.test.ts]
---

## 読むもの

- T-072、docs/08-quality-bar.md の4と7、apps/server/src/projects/story-runtime.ts。

## 出来上がりの条件

- ADVで決めたことが反映された構想を、制作進行中に作品の持ち主が読める。
- 他の利用者や認証のない要求は読めない。生成の検査結果を公開しない。
- 回帰試験を追加してゲートを通す。

## 報告

- 作った構想だけを、作品の持ち主に返す。作品に保存された構想を使い、生成の関門の内部データには新しい閲覧口を設けていない。
- API試験で構想から利用者の言葉を読めること、他の利用者は404、無効な認証は401を確認。ゲート全段通過。
- 既存の文章やページの配信を維持した。新しい依存、外部サービスの接続、公開操作はなし。
