---
id: T-029
title: 最初の5分の台詞を、性格×得意分野で分ける（推し）。出会いは得意分野から
model: opus
wave: 1
status: pending
deps: [T-027, T-028]
owns: [packages/contracts/src/behaviour.ts, packages/contracts/src/behaviour.test.ts, packages/contracts/src/parts.ts, packages/contracts/src/parts.test.ts, packages/contracts/src/content.test.ts, content/fronts/oshi/first-session/**, content/fronts/ceo/first-session/lines.json, content/personas/**, content/prompts/director/system.md, docs/02-oshi.md, docs/11-engagement.md, docs/director.md, docs/characters/README.md, tasks/T-025-personalities.md, tasks/T-026-director-implementation.md]
---

## 目的

推しの最初の5分の台詞が、性格の型ごとに得意分野を固定している（まっすぐ＝歌、けだるい＝絵、好奇心＝物語）。得意分野は性格と別に選ぶので、たとえば「まっすぐ」で「絵」を選ぶと、「歌を作ってる」と言ってしまう（T-021 の見つけたこと2、T-027 の見つけたこと）。T-025 が新しい型の台詞を書く前に、台詞の作りを直す。

## 決めたこと（オーナー、2026-11-16）

1. **台詞は、性格×得意分野で書く。** 何を作るか（質問、選択肢、品目、会場）は得意分野が決め、口調は性格が決める。得意分野に触れる台詞だけ、3通り（歌・絵・物語）書く。率いる側の「性格×品目」と同じ作り。
2. **出会いは、得意分野を先に選ぶ。** 好みの1回目を「何を作ってほしい？」（歌／絵とマンガ／物語とゲーム）にし、その分野の3人が現れる。

## この票で決めること（取りまとめ役）

- 台詞の番号：得意分野に触れる台詞は `<性格>_<名前>_<得意分野>`（例 `straight_meet_art`）と書き、`field` を持つ。触れない台詞は `field` を持たず、どの得意分野でも使う。
- 得意分野ごとのもの（質問の選択肢4つ、推しの題、好みの選択肢2つ、品目）は、`choices` と `recipes` で、得意分野ごとに1組。性格ごとには変えない（好みの答えが、品目の作りに実際に効くため）。
- 声：声は部品（15前後）で、性格の型と別に選ぶ。いまの `voice`（`voice/<性格>/…` の道筋）は、性格ごとに声が1つだと決めつけているので、`voiced`（声を録るかどうか）に替える。音声の置き場は `assets/voice/<声の番号>/<入口>/<台詞の番号>.ogg`。声の候補は、見た目と同じ性別の声から出す（`{i}` が、見た目の性別で決まるため）。
- 性格の型の例文（`samples`）は、口調の見本。例の中の品目（歌、絵、診断）は、得意分野に読み替えるよう、指示文に書く。例文は書き直さない。
- 公式の推し3人（直・宵・芹）は、街に住む公式のつくり手として、得意分野を持つ（`Persona.field`）。台本（`script.md`）は、この3人の、それぞれの得意分野の台詞で書く。

## やること

1. **型**（`packages/contracts/src/`）：`FirstSessionLine` に `field`（任意）。`field` があるときは、番号が `_<field>` で終わる。`ScriptedLine` の `voice` を `voiced` に替える。推しの `choices` の型（得意分野ごと）。`Persona` に `field`（任意）。
2. **台詞**（`content/fronts/oshi/first-session/lines.json`）：今の49行を、得意分野つきの番号と、どの得意分野でも使う台詞に分ける。今の3つの型（まっすぐ・けだるい・好奇心）の、ほかの2つの得意分野の台詞を書く。`choices` と `recipes` を得意分野ごとにする。率いる側（`content/fronts/ceo/first-session/lines.json`）は、`voice` を `voiced` に替えるだけ。
3. **台本**（`script.md`）：出会いの前に、得意分野を選ぶ段を足す。作る作品の表を、得意分野ごとにする。
4. **試験**：推しの性格の型ごとに、3つの得意分野の台詞がそろっている。番号と得意分野が合っている。率いる側の台詞は得意分野を持たない。推しの `choices` と `recipes` が得意分野ごとにある。台本との一致は、公式の3人の得意分野の台詞で比べる。
5. **文書と票**：`docs/02-oshi.md`（2、4）、`docs/11-engagement.md`（1）、`docs/director.md`（1、12、13）、`docs/characters/README.md`、`content/prompts/director/system.md`（例文の読み替え）、T-025（台詞の数と書き方）、T-026（台詞の選び方と、声の置き場）。

## やらないこと

- 新しい性格の型と、その台詞（T-025）。
- 出会いの画面と、選び方の実装（画面の票）。
- 声の提供元を選ぶこと、声を作ること（T-015 と、そのあと）。

## 出来上がりの条件

- 推しの性格の型のどれに、どの得意分野を組み合わせても、得意分野に合う台詞がある（試験で確かめる）。
- 公式の3人の台詞が、台本と一致する。
- `corepack pnpm run gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
