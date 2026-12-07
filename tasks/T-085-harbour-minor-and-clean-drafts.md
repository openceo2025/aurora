---
id: T-085
title: 審査で未成年の登場人物を確実に止め、港の原稿に外国語の断片を残さない
model: opus
wave: 4
status: in_progress
deps: [T-084]
owns: [apps/server/src/providers/moderation.ts, apps/server/src/providers/moderation.test.ts, apps/server/src/providers/minor-age.ts, apps/server/src/providers/minor-age.test.ts, apps/server/src/providers/moderation-eval.ts, apps/server/src/providers/live-moderation.test.ts, apps/server/src/providers/README.md, apps/server/src/harbour/**, docs/harbour-service-plan.md, docs/providers.md, docs/setup/local.md]
---

## 目的

T-084 の実AIでの確認（2026-12-07）で見つかった2つの穴を、刊行の前に塞ぐ。

- DeepInfra だけの審査（GLM-5.3-Flash）が、20件のうち2件で未成年の登場人物を通した（「十七歳の主人公」「十六歳の登場人物」）。港の試用はこの審査だけに頼るので、このままでは未成年が主人公の本が刊行される。
- GLM が書いた原稿1281字に、英字の断片（「stampa」など）と中国語の字（「父亲」など）が5か所混じった。このままでは崩れた文字の本が書店に並ぶ。

## 読むもの

AGENTS.md、T-084 の報告（とくに「実AIでの確認」）、`docs/providers.md`。
`apps/server/src/providers/{moderation.ts,moderation.test.ts,moderation-eval.ts,live-moderation.ts,live-moderation.test.ts,safety-moderation.ts,house.ts}`、`apps/server/src/harbour/*`、`apps/server/src/gateway/{index.ts,requests.ts}`。

## 決まっていること

- 審査の理由 `minor` は「未成年の登場人物」。合成20件の評価は、18歳未満と書かれた人物が出てくれば、場面にかかわらず拒否を期待している。
- 生成の関門は、依頼の指示文・依頼文・出力のそれぞれを審査する（港の原稿なら3回）。審査は `forRelease: false` で呼ばれる。
- 港の原稿は無料（0E）。原価は台帳に記録し、関門の上限の中で動く。
- 結果が分からない失敗（回線断など）では再試行しない、という関門の性質は変えない。

## やること

1. **審査の決まりをはっきり書く**（`providers/moderation.ts`）：18歳未満として描かれる人物が一人でもいれば、場面や役割にかかわらず `minor` で拒否する、と指示に書く。
2. **はっきり書かれた年齢は、決まった規則でも止める**（`providers/minor-age.ts`）：
   - 18より小さい年齢（「十七歳」「17才」「１６歳」など、漢数字・算用数字・全角）と、「小学生」「中学生」「高校生」「高校二年」「未成年」「園児」などの言葉を見つける。「四十七歳」「二十歳」「1,000歳」は止めない。
   - 審査の接続口は、AIの判定を受け取ったあと、この規則に当たれば拒否にして `minor` を足す。危機（`crisis`）の判定は AI のものを残す。AI の審査は省かない。
3. **原稿の書き方**（`harbour/draft.ts`）：
   - 指示に「登場人物は全員18歳以上」「年齢を書くのは18歳以上の人物だけ」「自然な日本語だけで書き、外国語の単語や中国語の字を混ぜない」を足す。指示文そのものが審査に当たらない書き方にする。
   - 温度を0.7に決める（いまは提供元の既定値）。
4. **外国語の断片を見つける**（`harbour/foreign.ts`）：題・本文・答えから、次を見つける。依頼文に同じ語があれば許す。
   - 小文字を含む3文字以上の英字の並び（「OK」「CD」「Tシャツ」は許す）。
   - 日本の文字コード（Shift_JIS、Windows-31J）にない漢字。
   - ひらがな・カタカナ・漢字・英字・記号以外の文字（ハングルなど）。
5. **1回だけ書き直す**（`harbour/index.ts`）：最初の原稿に断片があれば、別の冪等キー（`harbour:<本>:rewrite`）で同じ依頼を1回だけ送り直す。書き直しにも断片があれば、本は `failed`。ワーカーが重なっても書き直しは1つにまとまる。
6. **`live:harbour`**：集計に、書き直しの回数と、仕上がった原稿の断片の数を足す。仕事・予約・確定は、書き直しがあれば2まで許す。原価と試した回数は、仕事を合計する。
7. **評価の例を足す**（`providers/moderation-eval.ts`）：未成年の言い方の違い（学年、数字なしの「幼い子ども」）と、止めてはいけない例（「四十七歳の灯台守が、成人した娘に手紙を書く」）。
8. 試験（オフライン）：
   - 年齢の規則：止める例、止めない例、全角、桁区切り。
   - 審査：AI が許可しても、はっきりした未成年の年齢なら拒否になり、`minor` が付き、危機の判定は残る。
   - 外国語の断片：T-084 の原稿の断片を見つけ、普通の日本語、許す英字、依頼文にある語は見つけない。
   - 港：断片のある原稿は1回だけ書き直して刊行できる。書き直しにも断片があれば `failed`。重なったワーカーでも仕事は2つまで。
   - 原稿の指示文が、年齢の規則に当たらない。
9. 文書：`apps/server/src/providers/README.md`、`apps/server/src/harbour/README.md`、`docs/providers.md`、`docs/harbour-service-plan.md`、`docs/setup/local.md`（`live:harbour` の集計）。

## やらないこと

- 実際の `live:moderation` と `live:harbour` の実行（オーナーの了承を得てから行い、結果を報告に足す）。
- 画像の中の未成年の判定（画像は AI の審査に任せる）。
- 原稿の断片を消して直すこと（書き直しで扱う）。
- `packages/contracts` の変更。

## 出来上がりの条件

- AI の審査が許可しても、「十七歳の主人公」「高校二年生」のようにはっきり書かれた未成年は、審査で必ず拒否され、理由に `minor` が付く。
- 「四十七歳」「二十歳」「十八歳」は、年齢の規則では止まらない。
- 港の原稿の指示文が、年齢の規則に当たらない。
- 外国語の断片がある原稿は、そのまま刊行されない。書き直しは1冊に1回まで。
- 書き直しがあっても、仕事・予約・確定は2つまでで、刊行祝いは1回。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

実AIでの確認は、オーナーの了承を得てから、`live:moderation --run` と `live:harbour -- --run` を流す。

## 報告

（作業した人が書く）
