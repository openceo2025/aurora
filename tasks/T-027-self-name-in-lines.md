---
id: T-027
title: 台詞の中のつくり手自身の名前（{self}）と、台詞の記号の検査
model: opus
wave: 1
status: in_progress
deps: []
owns: [packages/contracts/src/behaviour.ts, packages/contracts/src/behaviour.test.ts, packages/contracts/src/content.test.ts, content/fronts/oshi/first-session/**, content/fronts/ceo/first-session/**, docs/director.md, docs/characters/README.md, docs/07-architecture.md, tasks/T-025-personalities.md, tasks/T-026-director-implementation.md]
---

## 目的

最初の5分の台詞に、公式の人物の名前（直、宵、芹、澄香、慧、千晴、巧）が書いてある。つくり手は部品の組み合わせで作り、名前は利用者が付けるので、合わない（T-021 の報告、見つけたこと1）。台詞から、つくり手自身の名前を取り除く。これから書く台詞（T-025）が、同じ間違いをしないように、型と試験でも止める。

## 決めたこと

- `{name}` は、呼び方の提案（`callNames`）で、すでに「利用者の名前」の意味で使っている。つくり手自身の名前を同じ記号にすると、取り違える。つくり手自身の名前は、ぶつからない **`{self}`** にする。
- 声は事前に録るので、利用者が付ける名前を、声の入った台詞に入れられない（`{call}` と同じ）。**声のある台詞は、名前を言わない**（名前は、会話の窓に出る）。名乗りたい台詞は、声のないものだけ、`{self}` を使う。
- 最初の社員（`firstStaff`）は、固定の公式の人物（巧）なので、ほかの人物が、その名前を呼ぶ台詞（「巧さんを呼びます」）は、そのまま残す。

## 読むもの

- [tasks/T-021-contracts-refactor.md](T-021-contracts-refactor.md)（報告の「見つけたこと」1と「型の変更願い」）
- `packages/contracts/src/behaviour.ts`（`ScriptedLine`、`FirstSessionLine`）、`content.test.ts`
- `content/fronts/*/first-session/lines.json`、`script.md`
- [docs/director.md](../docs/director.md)（1、13）、[docs/characters/README.md](../docs/characters/README.md)（2）

## やること

1. **型**：`ScriptedLine` と `FirstSessionLine` に、次の検査を足す。
   - 本文の `{…}` は、`{i}`（一人称）、`{call}`（利用者の呼び方）、`{self}`（つくり手自身の名前）だけ。ほかの記号（特に `{name}`）は落とす。
   - `{call}` か `{self}` を含む台詞に、`voice` を付けられない。
   - 型の説明に、3つの記号の意味と、声の決まりを書く。
2. **データ**：
   - 声のある台詞から、つくり手自身の名前と、名前の読み（「なお、って読む」など）を取り除く。言い方は、名前なしで自然になるように、最小限だけ直す。
   - 声のない台詞（巧の「巧です。しくみを作ります」）は、`{self}` にする。
   - `script.md` の同じ行を、合わせる。`lines.json` の `note` に、記号の説明を足す。
3. **試験**：
   - 型：知らない記号を落とす。`{call}`、`{self}` の台詞に声があると落ちる。`{self}` は、声のない台詞で通る。
   - 内容：最初の5分の台詞に、公式の人物の名前が入っていない（最初の社員の名前を除く）。本文が `script.md` と同じこと（`{i}` は一人称に、`{self}` は人物の名前に戻して比べる）。
4. **文書と案内**：
   - `docs/director.md`：台本つきの台詞の記号の置き換え（サーバーが、`agent.line` を出す前に行う）と、試験の項目を足す。
   - `docs/characters/README.md` の2：台詞で自分の名前を言わない決まりを足す。
   - `docs/07-architecture.md` の12：記号の説明に `{self}` を足す。
   - T-025 と T-026 の票に、決まりと、置き換えの処理を足す。

## やらないこと

- `{self}` を使う、新しい台詞を書くこと（T-025）。
- 記号の置き換えの実装（T-026。ここでは、仕様と試験の項目だけ）。
- 台詞を、得意分野（歌・絵・物語）で出し分けること（T-021 の報告の見つけたこと2。別の決めごと）。

## 出来上がりの条件

- 最初の5分の台詞に、公式の人物の名前が、最初の社員のほか、1つもない。声のある台詞は、名前も名前の読みも言わない。
- 型の検査が、知らない記号と、声つきの `{call}`・`{self}` を落とす（落ちる例のメッセージを、報告に書く）。
- `corepack pnpm run gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
