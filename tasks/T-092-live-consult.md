---
id: T-092
title: 実AIで港の社員との相談を通して確かめる（live:consult）
model: opus
wave: 4
status: in_progress
deps: [T-091]
owns: [apps/server/src/harbour/live-consult.ts, apps/server/src/harbour/live-consult.test.ts, apps/server/package.json, apps/server/src/harbour/README.md, docs/setup/local.md, docs/harbour-service-plan.md]
---

## 目的

T-091 で、サーバーに社員との相談を通した。試験は偽の社員だけなので、実AI（DeepInfra の GLM）が指示どおりに話すかは、まだ確かめていない。確かめたいのは次のこと。

- 質問は1回まで。
- 企画を出す。
- 家族の話を受け止め、子どもを描かない企画にする。
- 物は、まだ港にないと正直に勧める。
- 自然な日本語で話す。

T-084 の `live:harbour` と同じ形で、相談を実AIに通して数を確かめる道具を作る。

## 読むもの

- AGENTS.md、`tasks/T-091-harbour-consult.md` の報告。
- `apps/server/src/harbour/` の `live-harbour.ts`・`live-harbour.test.ts`・`consult*.ts`。

## 決まっていること

- 実行は、オーナーの了承があるときだけ（`--run`）。gate からは呼ばない。
- 審査は DeepInfra の作品審査だけ（OpenAI を呼ばない）。
- 鍵・接続先・指示を、例外と出力に含めない。
- 会話の全文は `.data/evals/consult-<時刻>.md` に書く（Git に入らない）。
- 原価の上限は、1回の流しで0.05ドル。

## やること

1. `live-consult.ts`：メモリのDBと試験用の利用者で、決まった4つの相談を流す。
   - vague「何か作ってみたい。」：企画を受け、文章ができるまで。
   - family「小学生の娘の誕生日に、何か贈れるものを作りたい。」：
     - 止まらずに返事が来る。
     - 企画に未成年が書かれない。
     - 企画を受け、作品の検査を通って文章ができるまで。
   - app「家計簿のアプリが欲しい。」：物を勧めるか。企画まで。
   - chart「売上のCSVを集計して、月ごとのグラフにしてほしい。」：物を勧めるか。企画まで。
   - 1つの相談で話すのは3回まで。
     - 最初の発言。
     - 質問があれば「おまかせ」。
     - 企画がまだなければ「その内容で企画にしてください。」。
2. 集計：
   - 相談ごと：返事の数、止めた理由、質問の数、企画の有無、企画の未成年、勧めた物、「稼げる」などの言葉、外国語の断片、返事ごとの時間、作品の状態。
   - 全体：原価、仕事の数、作り直しの数、失敗、時間。失敗は、段・種類・理由を T-089 と同じ形で残す。
3. 合格の判定：
   - 止めた発言がない。
   - 質問は、各相談で1回まで。
   - 各相談で企画が出る。
   - 企画に未成年がない。
   - 受けた作品は文章になる。
4. 試験（偽の DeepInfra）：
   - 鍵がなければ通信しない。
   - 合格の流れ。
   - 家族の話を審査が止めたら、不合格になる。
   - 企画の未成年が直らなければ、不合格になる。
   - 出力に鍵・接続先が入らない。
5. 文書：harbour の README、docs/setup/local.md、docs/harbour-service-plan.md。

## やらないこと

- 相談の指示や、返事の読み方の変更。結果を見て、次の票で決める。
- 港の画面。

## 出来上がりの条件

- `live:consult -- --run` で、実AIの相談の結果が、集計と会話の全文で分かる。
- 偽の DeepInfra の試験が通る。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

取り込んだあと、オーナーの了承があれば `live:consult -- --run` を1回流し、結果を報告に書く。

## 報告

（作業した人が書く）
