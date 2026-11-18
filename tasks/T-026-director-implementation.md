---
id: T-026
title: ふるまいの芯の実装（場面を選ぶ、指示を組む、台詞を受け取る、絆、絵を選ぶ）
model: opus
wave: 1
status: in_progress
deps: [T-001, T-021, T-009]
owns: [packages/core/src/index.ts, packages/core/src/director/**, packages/core/src/bond/**, packages/core/src/sprites/**, packages/core/src/situations/**, apps/server/src/director/**]
---

## 目的

T-009 が書いた仕様とデータを、動く部品にする。判断はすべて仕様に書いてある。仕様にないことを足さない。

## 読むもの

- [docs/director.md](../docs/director.md)（全部。これが仕様。末尾の「試験の一覧」を、そのまま試験にする）
- [docs/11-engagement.md](../docs/11-engagement.md)（4、6、9）
- `content/bond.json`、`content/situations.json`、`content/emotions.json`、`content/outfits.json`、`content/prompts/director/`、`content/fronts/*/beats/`
- `packages/contracts/src/`（T-021 のあとの形）

## やること

1. **純粋な部品（`packages/core`）**。時計、乱数、通信、ファイルに触れない。必要なものは引数で受け取る。
   - 場面を選ぶ（docs/director.md の3）。
   - 指示を組む（4）。文字数の上限を守り、切るときの順番も仕様どおりに。
   - 返事を受け取る（5）。3つの部分に分け、形が崩れていても台詞を救う。
   - 決まりの検査（6）。言葉の一覧は content から受け取る。
   - 絆（7）。点、1日の上限、段。
   - 絵を選ぶ（8）と、服を決める（9）。
   - 状況を判定する（10）。
2. **サーバー側（`apps/server/src/director`）**：出来事を受けて、上の部品を順に呼び、生成の関門（T-004）へ文章を頼み、結果を出来事（`agent.line`、`bond.changed`、`sprite.first_seen`）として出す。台詞は、流しながら返す。台本つきの台詞は、記号（`{i}`、`{call}`、`{self}`）を置き換えてから出す（docs/director.md の1。試験の32〜35）。置き換え先がなければ、出さずに記録する。推しの最初の5分の台詞は、つくり手の性格の型と得意分野で選ぶ（`field` が同じか、`field` のない台詞。試験の36）。声は、`voiced` の台詞だけ、つくり手の声の音声（`assets/voice/<声の番号>/<入口>/<台詞の番号>.ogg`）を付ける（試験の37）。
3. **データの読み込み**：`content/bond.json`、`situations.json`、`emotions.json`、`outfits.json`、場面のデータを、型で検査して読む。足りない型があれば `packages/core` の中に置き、報告の「型の変更願い」に書く。
4. **試験**：docs/director.md の「試験の一覧」を全部。偽の文章の部品（決まった返事を返す）を使う。

## やらないこと

- 仕様とデータの変更。おかしいと思った点は、直さずに報告に書く。
- 記憶の保存と要約（第2波）。渡された記憶を使う側だけ。
- 本物のAIモデルを呼ぶこと。

## 出来上がりの条件

- 「試験の一覧」の全項目に、試験がある。
- 偽の返事1,000通りで、決まりの違反（お金を求める、来訪を責める、3文を超える、質問が2つ）が、画面へ出る台詞に1つも残らない。
- 絆の下限に届かない絵、状況が合わない親密の絵が、選ばれない。
- 新しい「初めて見る顔」は、1回の訪問に1つまで。
- 台本つきの台詞の記号が、見た目の性別・選ばれた呼び方・いまの名前に置き換わる。名前を変えたあとは、変えたあとの名前になる。
- 場面や状況を1つ足すのに、コードを変えずに済む（試験用のデータを足して確かめる）。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
