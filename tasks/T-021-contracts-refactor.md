---
id: T-021
title: 共通の型の作り直し（見た目・性格・声・関係、絵の目録）
model: opus
wave: 1
status: in_progress
deps: []
owns: [packages/contracts/**, content/personas/**, content/personalities/**, content/fronts/oshi/first-session/lines.json, content/fronts/ceo/first-session/lines.json]
---

## 目的

人物を「固定の1人」から「部品の組み合わせ」に変え、表情を「9種類の列挙」から「150枚の絵の目録」に変える。ほかの票が作り始める前に、型をこの形にそろえる。T-001 と並行で進めてよい。

## 読むもの

- [docs/07-architecture.md](../docs/07-architecture.md)（12。これが仕様）
- [docs/director.md](../docs/director.md)（14。ふるまいの側からの変更願い。5と10も読む）
- [docs/02-oshi.md](../docs/02-oshi.md)（2）、[docs/10-art-brief.md](../docs/10-art-brief.md)（1）、[docs/11-engagement.md](../docs/11-engagement.md)（4）
- `packages/contracts/src/`（全部）、`content/personas/`、`content/fronts/*/first-session/`

## やること

1. **感情と絵**：
   - `Expression`（9値の列挙）をやめる。`Emotion`（英小文字の名前。値は content で決める）と `SpriteId` を足す。
   - `Sprite`：番号、組（base / work / outfit / close）、感情、強さ（1〜3）、しぐさ（任意）、服（default / formal / sport / off）、絆の下限（0以上の整数）、状況（任意の名前）、説明、描くときの指示文。
   - `SpriteCatalogue`：感情の名前の一覧と、絵の一覧。番号の重複なし、感情は一覧にあるものだけ、を検査する。
2. **人物の部品**：
   - `Look`：番号、性別（female / male）、絵柄（2d / 2_5d / real）、味、主の色、絵の置き場、持っている絵の番号の一覧、設計（年代は18以上、髪、目、体つき、服、立ち方、描くときの指示文）、おすすめ（性格の型を役ごとに1つずつ、声、得意分野、名前の候補3つ）。
   - `Personality`：番号、役（oshi / secretary / staff / companion）、型の名前、口調、芯、弱み、夢、好き、苦手、一人称（男女それぞれ）、呼び方の提案（3つ以上）、やらないこと、例文（5つ以上）。
   - `Voice`：番号、提供元、提供元での番号、性別、説明。
   - `Relation`：番号、名前、AIモデルへの指示。
   - `Persona`：決まった組み合わせに名前を付けたもの（公式の人物）。番号、役、入口、名前、読み、見た目（任意）、性格、声（任意）、関係（任意）、得意な力、最初から使える力、派遣元。
3. **台本つきの台詞**：`ScriptedLine` は、表情の代わりに、感情と強さ（省くと2）、しぐさ（任意）を持つ。本文の `{i}` は一人称、`{call}` は呼び方に置き換わる、と型の説明に書く。
4. **写し・出来事・命令**：
   - `AgentView`：名前、見た目、性格、声、関係、いま出している絵、出たことのある絵の一覧を足す。持ち込みの人物（content にない見た目と口調）も表せる形にする。
   - `agent.line`：感情、強さ、絵の番号を運ぶ。
   - 出来事を足す：`sprite.first_seen`（つくり手、絵の番号）。
   - `home.create` と `shop.hire`：見た目、性格、声、関係、名前、得意分野を受け取る。名前を変える命令を足す。
5. **今ある content を、新しい形へ移す**：
   - `content/personas/*.json` の7人を、性格の型7つ（`content/personalities/`：straight、languid、curious、orderly、numbers、cheerful、craftsman）と、名前つきの組み合わせ7つ（`content/personas/`。見た目は、T-023 が出来るまで空）に分ける。
   - `lines.json`：`persona` を性格の型の番号に、`expression` を感情に変える。一人称（おれ、僕、わたし、私、自分）は `{i}` に置き換える。本文のほかの部分は変えない。声のファイル名は、性格の型の番号に合わせて付け直す。
6. **ふるまいの仕様からの変更**（[docs/director.md](../docs/director.md) の14）：場面に `when` を足す。きっかけに `closing` を足す。画面が届ける事実の命令（作品を見終えた、共有した、作りかけを押した、何もせず過ごした秒数）を足す。写しに、つくり手ごとの絆と図鑑を持たせる。`content/emotions.json`、`bond.json`、`situations.json`、`outfits.json`、`banned.json` の型を足し、今あるデータがそのまま通ることを確かめる。
7. 型の説明（コメント）は日本語で、何のための項目かを書く。

## やらないこと

- 絵を選ぶ処理（T-009）。データの中身を増やすこと（T-023、T-024、T-025）。
- [docs/07](../docs/07-architecture.md) の12にない設計の変更。足りないと思った項目は、報告に書く。

## 出来上がりの条件

- 型検査が通る。
- 移した content（性格の型7、組み合わせ7、台詞106行）が、新しい型の検査を通る。台詞の本文は、一人称の置き換えを除いて、移す前と同じ。
- 前の9つの感情の名前（neutral、smile、shy、thinking、surprised、troubled、serious、down、proud）が、感情として使える。
- 18歳未満の見た目、番号の重複、一覧にない感情が、検査で落ちる（確かめた例を報告に書く）。
- 試験の道具（T-001）がまだなければ、型検査と、content を型で読む確認だけを行い、そう報告する。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
