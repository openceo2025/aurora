---
id: T-021
title: 共通の型の作り直し（見た目・性格・声・関係、絵の目録）
model: opus
wave: 1
status: done
deps: []
owns: [packages/contracts/**, content/personas/**, content/personalities/**, content/fronts/oshi/first-session/lines.json, content/fronts/ceo/first-session/lines.json, content/fronts/oshi/first-session/script.md, content/fronts/ceo/first-session/script.md, packages/core/tsconfig.json, docs/07-architecture.md, tasks/T-006-adv-stage.md, tasks/T-013-content-data.md, tasks/T-023-looks.md, tasks/T-024-sprite-catalogue.md, tasks/T-025-personalities.md]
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

作業：Sonnet 5.5（2026-11-16）。票には `model: opus` と書いてあるが、実際に動いていたのは Sonnet 5.5（T-001 の報告と同じ）。

### 変えたファイル

- **型**（`packages/contracts/src/`）
  - 新しいファイル：`sprites.ts`（感情の一覧、絵の目録）、`parts.ts`（見た目・性格の型・声・関係・公式の人物、利用者の選択）、`behaviour.ts`（場面、台詞、条件、絆、親密の状況、服、出してはいけない言い方、最初の5分の台詞）。
  - 直したファイル：`ids.ts`、`common.ts`、`catalogue.ts`（人物と場面を、新しいファイルへ移した）、`world.ts`、`events.ts`、`commands.ts`、`ports.ts`、`index.ts`、`package.json`（試験と `@types/node` を足した）、`tsconfig.json`。
  - 試験（5ファイル、110本）：`sprites.test.ts`、`parts.test.ts`、`behaviour.test.ts`、`protocol.test.ts`、`content.test.ts`（リポジトリの `content/` を、実際に読んで検査する）。
- **content**：`content/personalities/*.json`（性格の型7つ。新規）、`content/personas/*.json`（名前つきの組み合わせ7つ。作り直し）、`content/fronts/{oshi,ceo}/first-session/lines.json`（台詞106行を新しい形へ）、同じ場所の `script.md`（置き換えの説明を1文足した）。
- **文書・ほかの票**：`docs/07-architecture.md` の12（予定の箇条書きを、作った型の表に替えた）、T-006、T-013、T-023、T-024、T-025 の「読むもの」（型が `catalogue.ts` から、`parts.ts`・`sprites.ts`・`behaviour.ts` へ移ったため）。
- **`packages/core/tsconfig.json`**：`DOM` の型を外した（下の「見つけたこと」の4）。

### 作った型（票の項目との対応）

| 票の項目 | 型 |
|---|---|
| 1 感情と絵 | `Emotion`、`Gesture`、`SpriteId`（番号）、`Intensity`（1〜3）、`Outfit`、`SpriteGroup`、`Sprite`、`SpriteCatalogue`、`SpritesFile`、`EmotionsFile`。`Expression`（9値の列挙）は、なくした |
| 2 人物の部品 | `Look`（`LookDesign`、`LookRecommendation`）、`Personality`、`Voice`、`Relation`、`Persona`、`LookStyle`、`Gender` |
| 3 台本つきの台詞 | `ScriptedLine`：`emotion`、`intensity`（省くと2）、`gesture`、`voice`。`{i}`、`{call}` の意味は、型の説明に書いた |
| 4 写し・出来事・命令 | `AgentView`（名前、見た目、性格、声、関係、感情、強さ、いまの絵、絆、図鑑）。`agent.line`（感情・強さ・しぐさ・絵の番号）、`sprite.first_seen`、`agent.renamed`。`home.create`、`shop.hire`（`build`）、`agent.rename`。持ち込みの見た目と口調は、`LookRef` / `PersonalityChoice` の `custom` で表す |
| 6 ふるまいの仕様から | `Beat.when`（`When`。書ける言葉が決まっていて、知らない言葉は落ちる）、`BeatTrigger` に `closing`、画面が届ける4つの命令（`work.report_viewed`、`work.report_shared`、`project.report_wip_tapped`、`home.report_idle`）、`BondFile`、`SituationsFile`、`OutfitsFile`、`BannedFile` |
| （追加） | `Field`（song / art / story）と `FIELD_PRIMITIVES`、`AgentBuild`、`LookChoice`、`FirstSessionFile`、`AbortSignalLike` |

### 確かめた結果

- `corepack pnpm run gate` が、全段通る（contracts 110、core 2、web 8、server 35 + 本物の PostgreSQL 用の2本は既定では実行しない、道具15）。
- **移した content が、新しい型の検査を通る**：性格の型7、名前つきの組み合わせ7、台詞106行（推し49、率いる57）。台詞の本文は、`{i}` を元の人物の一人称に戻すと、台本（`script.md`）の「…」の中の文と、すべて一字一句同じ（`content.test.ts` で、毎回確かめる）。
- **前の9つの感情の名前**（neutral、smile、shy、thinking、surprised、troubled、serious、down、proud）が、`content/emotions.json` にあり、感情として使える（試験）。
- **落ちる例**（実際のメッセージ）：
  - 17歳の見た目 → `[design.age] Too small: expected number to be >=18`
  - 絵の番号の重複 → `[sprites.1.id] 絵の番号が重なっています：neutral_2`
  - 一覧にない感情 → `[sprites.0.emotion] 感情の一覧にありません：furious`
  - close なのに状況がない → `[situation] 親密（close）の絵には、状況が要ります`
  - 知らない条件の言葉 → `Unrecognized key: "moonPhase"`
  - 前の形の台詞（`expression`） → `[lines.0.emotion] Invalid input: expected string, received undefined`
- **試験が、データの壊れを見張っていること**：content を、わざと5か所壊し（本文を台本と違うものに、一覧にない感情、{call} の台詞に声、前の形のキー、存在しない性格の型）、すべての壊れが、対応する試験で落ちることを確かめた（確かめたあとは、元に戻した）。
- 台詞の移し替えは、変換の道具（1回だけ使って捨てた）の中でも、「`{i}` を元の一人称に戻すと元の文と同じ」を、1行ずつ確かめた。

### 置いた仮定

- 性格の型の「名前」は、`docs/characters/README.md` の「持ち味」から取った（まっすぐな努力家、気だるげな天才肌、好奇心の強い後輩気質、落ち着いた段取り上手、穏やかで数字に強い、明るく動きが速い、無口で手が速い職人）。
- 性格の型の一人称（男女）は、元の人物の一人称を、その人物の性別の側に置き、反対側は次のようにした：straight の女＝わたし、languid の女＝わたし、curious の男＝僕、cheerful の男＝僕、orderly・numbers・craftsman は、男女とも同じ（私、私、自分）。**T-025 で見直す。**
- `lines.json` の `choices`（質問の選択肢）と `recipes`（最初の作品）の添え字を、人物の番号から性格の型の番号に替えた。中身は変えていない。
- `agent.line` は、絵の番号（`spriteId`）を運び、絵の場所（URL）は運ばない。画面は、見た目ごとの絵の一覧（manifest）から、端末に合う大きさを選ぶ（`docs/10-art-brief.md` の6、T-018）。持ち込みの見た目だけが、`manifestUrl` を持つ。
- `Look.recommend.personalities` は、役ごと（推し、秘書、社員）の3つが必須。`voice`、`field` は任意。
- 親密（close）の絵には状況が必須、それ以外の絵は絆の下限が 0。`docs/10-art-brief.md` の1（最初から使える100枚＋親密の50枚）に従った。
- `Persona` には、見た目が決まるまでの間、一人称と色を決めるために、`gender`（必須）、`age`、`themeColor`（任意）を残した。
- 画面が届ける事実の命令の名前は、`*.report_*` にした（サーバーが決めた事実ではなく、画面が届ける事実だと分かるように）。
- `When` は、書いていない言葉を受け付けない（`strictObject`）。条件の言葉を足すときは、型を直す。

### 見つけたこと

1. **最初の5分の台詞に、公式の人物の名前が残っている。**「直。なお、って読む」「秘書の澄香です」「巧です」など。組み合わせで作る人物は、名前を利用者が付けるので、この部分は合わない。本文は変えない決まりだったので、そのままにした。つくり手自身の名前の置き換え（`{name}`）が要る（下の「型の変更願い」）。直す場所は、T-025（新しい型の台詞を書く）と、第2波の最初の5分の票。
2. **`choices` と `recipes` は、本来、得意分野（`Field`）で決まる。** 最初の作品は、推しの性格ではなく、利用者が選んだ得意分野（歌／絵とマンガ／物語とゲーム）で決まるため。いまは、元の人物の組み合わせ（歌＝straight、絵＝languid、物語＝curious）のままで、`Field` からは引けない。
3. **`{i}` を含む台詞の声は、男女で別に録る必要がある**（一人称が違うため）。`{i}` のない台詞は、共通。事前に録る声の票（T-041）で扱う。
4. `packages/contracts/src/ports.ts` が `AbortSignal` を使っていたため、`packages/core` が `DOM` の型を入れていた（T-001 の報告）。ブラウザにも Node にも頼らない `AbortSignalLike` に替え、core の `tsconfig.json` から `DOM` を外した。
5. `content.test.ts` は、contracts の中から `content/` を読んでいる。T-013 の `@aurora/content`（読み込みと検査）が出来たら、重なる検査を、そちらへ移す。
6. 新しい型の台詞（T-025）は、`content.test.ts` の検査を、そのまま受ける：番号の形、言うのは存在する性格の型、感情は一覧にある、{call} の台詞に声なし、お金や来訪を責める言葉なし、役と入口が合う。

### 型の変更願い

- 台詞と呼び方の置き換えに、**`{name}`（つくり手自身の名前）**を足したい。`ScriptedLine` の説明、指示文のひな形（`content/prompts/director/system.md`）、T-026 の置き換えの処理に関わる。台詞を直す前に、決める必要がある（見つけたこと 1）。

### 外に出る操作

なし（ローカルでの編集と試験だけ）。
