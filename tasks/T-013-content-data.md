---
id: T-013
title: データの読み込みと、最初のデータ
model: deepseek
wave: 1
status: done
deps: [T-001, T-021]
owns: [packages/content/**, content/studios.json, content/agencies.json, content/places.json, content/residents.json, content/items.json, content/milestones.json, content/economy.json, content/recipes/_drafts/**]
---

## 目的

街、住民、スタジオ、派遣元、品物、節目、数字のデータを、決められた型どおりに作る。読み込むときに必ず検査し、間違ったデータで動かないようにする。

## 読むもの

- [docs/04-town-and-market.md](../docs/04-town-and-market.md)（2、3）
- [docs/05-catalogue.md](../docs/05-catalogue.md)（2、3、5、7）
- [docs/06-economy.md](../docs/06-economy.md)（2〜6）
- [docs/03-ceo.md](../docs/03-ceo.md)（7、8）
- `packages/contracts/src/catalogue.ts`（全部）。人物・絵・ふるまいの型は `parts.ts`、`sprites.ts`、`behaviour.ts`（T-021 が分けた）

## やること

1. **`packages/content`**（`@aurora/content`）：`content/` のJSONを読み、`@aurora/contracts` の型で検査して返す関数。番号の重複、存在しない番号への参照（例：品目が指す会場）を調べる。`content:check` の操作を付け、`gate` で走るようにする。
2. **データ**（文書の表を、そのまま写す。数字を勝手に変えない）：
   - `studios.json`：6つ（docs/05 の2）。値段は docs/06 の5の幅の中で、text と code は 0、image 1,500、music 2,500、voice 2,000、video 4,000。
   - `agencies.json`：標準1つ（`house`、会話0E、倍率1000）と、上位の仮の8つ（OpenAI、Anthropic、Google、Meta、xAI、Qwen、GLM、DeepSeek）。モデル名は `"TODO"` にし、vendor に提供元の名前だけを書く。確かな名前と値段は T-015 のあとで入れる。
   - `places.json`：13か所（docs/04 の2、docs/10 の3の6）。地図の位置は、重ならないように仮で置く。
   - `residents.json`：**200人**。年齢は18〜79でばらける。名前、口調の一行、好みの札（下の一覧から3〜6個、強さつき）、よく行く会場、よく動く時刻、財布。同じ名前、同じ口調を作らない。実在の人物や既存の作品の人物の名前を使わない。
   - `items.json`：家具20、衣装10、小物10、資源5（docs/05 の7）、技能6（力ごとに1つ）。値段は docs/06 の5の幅の中。
   - `milestones.json`：入口ごとに10。
   - `economy.json`：docs/06 の数字。
   - `recipes/_drafts/*.json`：15品目（docs/05 の3）の下書き。番号、名前、説明、まとまり、必要な力、見せ方、会場、重さ、目安の秒数、段の並びと「いまやっていること」の一言。指示文（prompt）は空でよい。`quiz` と `illust` は T-012 が本物を作るので、下書きだけ置く。
3. **好みの札の一覧**（住民と品目の両方で使う。足さない）：
   `かわいい、かっこいい、泣ける、笑える、こわい、不思議、恋、友情、家族、仕事、日常、冒険、歴史、未来、動物、食べ物、音楽、ゲーム、学び、癒やし、刺激、短い、じっくり、おしゃれ、なつかしい`
4. 試験：全データが検査を通る。わざと壊したデータ（番号の重複、存在しない会場、17歳の住民）が、それぞれ落ちる。

## やらないこと

- 人物（`content/personas`、`content/personalities`、`content/looks`）、絵の目録（`content/sprites.json`）、関係、場面（`content/fronts`）。別の票の持ち場（T-021、T-023、T-024、T-025、T-009）。ただし、読み込んで検査する関数は、これらも読めるように作る。
- 型（`packages/contracts`）の変更。足りない項目があれば、報告の「型の変更願い」に書く。

## 出来上がりの条件

- `corepack pnpm run gate` の「データの検査」が実際に走り、通る。
- 住民200人の好みの札が、一覧のどれにも偏りすぎていない（どの札も、10人以上60人以下）。
- 画面に出る文（名前、説明、口調）が、短く自然な日本語。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

### 変えたファイル

- `packages/content/`（新規）: `package.json`、`tsconfig.json`、`src/files.ts`（ファイルの入れ物の型）、`src/validate.ts`（読み込みと検査）、`src/index.ts`、`src/check.ts`（`content:check`）、`src/content.test.ts`、`src/validate.test.ts`
- `content/studios.json`、`content/agencies.json`、`content/places.json`、`content/residents.json`、`content/items.json`、`content/milestones.json`、`content/economy.json`（新規）
- `content/recipes/_drafts/` に15品目（quiz、minigame、novel_game、story、picture_book、manga4、song、bgm、voice_drama、illust、sticker_set、mv、tool、site、post_kit）
- `pnpm-lock.yaml`: 新しい workspace パッケージのため
- `tasks/T-013-content-data.md`: status とこの報告

### 確かめ方

- `corepack pnpm install` で lock を更新。
- `corepack pnpm --filter @aurora/content run content:check`: スタジオ 6、派遣元 9、場所 13、会場 7、住民 200、品物 51、節目 20、品目（本物）2、品目（下書き）15、値段 15。
- `corepack pnpm --filter @aurora/content run test`: 16件すべて通過。実データが検査を通ること、数と会場が文書どおりであること、好みの札がどの札も36人であることを確かめた。
- わざと壊したデータの試験: スタジオの番号重複、`places.json` にない会場 `nowhere`、17歳の住民を、それぞれ `validateContent` が `ok: false` で落とす。
- `corepack pnpm run gate`: 全段通過（タスク票32枚、書式、型、lint、道具42件、試験 contracts 144・content 16・core 23・web 78・server 78、データの検査、ビルド、空白）。「データの検査」で `packages/content content:check` が実際に走った。

### 残ったこと

- 上位8社のモデル名は `"TODO"`、`talkMilliEnergy` と `workPermille` は仮置き（1000）。T-015 のあとで確定する。
- ショートストーリーの表紙（＋2E）と、歌の短い版を、いまの `Recipe` の型では表せない。値段は本文・通常版だけを持たせた。
- 家具・衣装・小物の個別の名前と値段は文書に表がないため、幅（50〜800）の中で仮に作った。
- 本物の `content/recipes/quiz.json` と `illust.json` は T-012 の持ち場で、下書きと同じ番号が別ファイルとして並ぶ。値段は1つ。本物に差し替えるときに下書きをどうするかは T-012 で決める。
- 15品目の「小」は45〜90秒にした。docs/05 の「小＝1分以内」と、見本品目の quiz 75秒・illust 85秒が合わないため（下の「見つけたこと」）。
- 場所の13か所は docs/04 の2から起こした。票の「docs/10 の3の6」は場所の表ではなかった（下の「見つけたこと」）。

### 置いた仮定

- content のファイルの形は、既存の `content/*.json` に合わせて `{ "note": "...", "<collection>": [...] }` の入れ物にした。品目は1ファイル1つ（`_drafts` も同じ）。契約の型は変えていない。
- 地図の位置は 0〜1 の重ならない仮置き。道や当たり判定は持っていない。
- 住民200人は一時的な生成スクリプト（コミット前に削除）で作った。名前は70姓×120名の組み合わせ、口調は20の話し方×10のくせ、好みの札は人数の少ない札から配分してどの札も36人にした。年齢は18〜79の62通りがすべて出る。よく行く会場は1〜3か所、よく動く時刻は5つの時間帯、財布は low 50%・mid 30%・high 20%。
- 経済の `dailyCostCap` は docs に直接の数字がないため、「1日の付与相当E ÷ 2.5（原価換算）÷ 150円/ドル」をマイクロ米ドルに換算した（無料 26,667、980円 88,889、2,980円 293,333、9,800円 1,066,667 MicroUsd）。
- 全体・1日の原価 3,000円を 20,000,000 MicroUsd（150円/ドル）にした。
- 診断とイラストの下書きの会場は、見本品目のとおり `arcade` と `gallery` にした。
- 品目と資源の `fronts` は、両方の入口で使えるように `["oshi", "ceo"]` にした。
- 節目の `still` は、一枚絵が残るもの（はじめての発表、絆、1か月）だけ true にした。
- `firstSession` は、small かつ90秒以内の7品目に true にした。
- 品目の `estimatedSeconds` は、小45〜90、中120〜180、大240〜320 にした。
- 技能6品目は力ごとに1つだけを持ち、所持の判定は別の票に任せる。資源5品目は docs/05 の7の5つ（本棚、看板、連携、記憶、編成枠）にした。
- `tool` の見せ方は「ページ／コード」の2択なので `page` にした。
- `mv` の「image+music または voice+video」は、下書きでは image+music+video の組み合わせにした。

### 見つけたこと

- 票の「docs/10 の3の6」は場所の表ではない。`docs/10-art-brief.md` は立ち絵の文書で、場所は docs/04 の2にしかない。13か所は docs/04 の2（家1、会場7、スタジオ通り、派遣会社通り、店、広場、空き地）から起こした。
- docs/05 の3の「小＝1分以内」と、見本品目 quiz（75秒）・illust（85秒）の秒数が合わない。
- docs/05 の3で、story は text のみ、表紙は＋2E、song は text+music。1つの `Recipe` に「品質違い」「短い版」を持つ場所がない。
- docs/05 の5で mv は「image+music または voice+video」だが、`requires` は「全部そろうと開く」なので、またはを表せない。
- docs/06 の「会話（上位）1〜8E/回」の幅を、`Agency.talkMilliEnergy`（整数の milliE）は1つの値でしか持てない。
- `RecipeStep.kind` に `video` がなく、映像の組み立ては `compose` + `primitive: "video"` で表した。`assemble` は primitive を持てない決まりのため。

### 型の変更願い

1. `Recipe` の値段に、表紙つき・短い版のような別 SKU を持てるようにしてほしい（story の＋2E、song の短い版）。
2. `Recipe.requires` の「または」を表せるようにしてほしい（mv の image+music / voice+video）。いまは全部そろう形で書いた。
3. `Agency.talkMilliEnergy` に幅（1〜8E/回）か、モデルごとの値を持てるようにしてほしい。いまは仮に 1000 milliE。
4. `Place` に、道や当たり判定、地図の絵の参照を持てるようにしてほしい。いまは x,y だけの仮置き。

### 外に出る操作

なし。外部のAI・APIの呼び出し、公開、送信、支払い、GitHub への押し出し、land はしていない。

### コミット

- `75bfceb` docs(content): start content data task
- `e5f9d84` feat(content): load and validate the first town data
- この報告を含むコミット（status: review）

### 検査役の確認

- 差分と票の出来上がりの条件を照合し、DeepSeek の提出コミット `478e446` で全体の `gate` を通した。
- 住民200人について、札を3、4、5、6種類持つ人が各50人で、25種類のどの札も36人に割り当てられていることを確認した。場所13か所（うち会場7か所）、品目51件、節目20件、下書き15件、実行できる見本2件、価格15件を確認した。見本と下書きの会場IDは一致している。
- 検査中に見つけた著名人と同じ住民名6件を変更した。MV下書きの音楽工程を `music` に直し、日次の原価上限の換算式の説明を実データに合わせた（`bb21848`）。修正後のデータ検査と差分の空白検査は通過した。
- 地図上の座標や上位モデルの設定には上記の仮置きが残る。検査中に外部サービスへの接続は行っていない。
