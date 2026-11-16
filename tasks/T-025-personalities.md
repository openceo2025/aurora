---
id: T-025
title: 性格の型18と、型ごとの最初の5分の台詞、関係3つ
model: deepseek
wave: 1
status: review
deps: [T-021, T-029]
owns: [content/personalities/**, content/relations.json, content/fronts/oshi/first-session/lines.json, content/fronts/ceo/first-session/lines.json]
---

## 目的

性格の型を、7つ（T-021 が移したもの）から18に増やす。新しい型のそれぞれに、最初の5分の台詞を書く。どの型も、男女どちらの見た目でも使えるようにする。

## 読むもの

- [docs/characters/README.md](../docs/characters/README.md)（1、2。全員に共通する決まり）と、7人の設定書（**書き方と深さの手本**）
- `content/fronts/oshi/first-session/script.md`、`content/fronts/ceo/first-session/script.md`（場面と、台詞の役目）
- `content/personalities/`（T-021 が移した7つ）と、`lines.json` の今の106行
- [docs/11-engagement.md](../docs/11-engagement.md)（4、6、9）
- `packages/contracts/src/parts.ts`（`Personality`、`Relation`）、`behaviour.ts`（`ScriptedLine`、`FirstSessionFile`）

## やること

1. **新しい性格の型11**：

   | 役 | 番号 | ひとこと |
   |---|---|---|
   | 推し | gentle | おだやかな年上。急がせない。褒めるのがうまい |
   | 推し | proud | 誇り高い職人。妥協しない。認めた相手には素直 |
   | 推し | playful | いたずら好き。からかうが、作品には真剣 |
   | 推し | shy | 人見知りの努力家。声が小さい。作品で語る |
   | 推し | cool | 理知的で、少し皮肉屋。根はやさしい |
   | 秘書 | veteran | 落ち着いた年長の参謀。短く、的確 |
   | 社員 | chatty | おしゃべり。報告が楽しい |
   | 社員 | careful | 慎重。確かめてから出す |
   | 社員 | dreamer | 夢見がち。思いつきが多い |
   | 社員 | rival | 負けず嫌い。順位を気にする |
   | 社員 | mellow | のんびり。あわてない |

   1つごとに、型のデータ（口調、芯、弱み、夢、好き、苦手、一人称の男女、呼び方の提案3つ、やらないこと、例文10）。設定書の7人と同じ深さで書く。
2. **最初の5分の台詞**：推し向けの5つと、秘書向けの1つについて、台本の全場面の台詞を書く（今ある型と、同じ番号の付け方、同じ場面、同じ役目）。社員向けは、巧と同じ3行（番号は `<型>_arrive`、`<型>_start`、`<型>_done`。場面も巧と同じ）。**社員の台詞は文字だけ**で、`voiced` を書かない（率いる側の script.md の0と5。試験で確かめる）。
   - **推しの台詞は、性格の型×得意分野で書く**（T-029）。得意分野に触れる台詞（出会い、自己紹介の1つ目、質問、受け取る、好み、完成、発表、反応、別れ際）は、歌・絵・物語の3通り。番号は `<型>_<名前>_<得意分野>`、`field` を書く。得意分野に触れない台詞（自己紹介の2つ目、呼び方、好みへの返事）は、`field` なしで1通り。手本は、まっすぐ・けだるい・好奇心の41行ずつ（`done_lyrics_first` は歌だけ）。推しの新しい型5つで、205行。
   - 質問の選択肢、推しの題、好みの選択肢、品目は、得意分野ごとに決まっている（`choices`、`recipes`）。書き足さない。好みを聞く台詞は、その得意分野の選択肢を2つとも口にし、自分で決める台詞は1つ目を選ぶ（試験で確かめる）。
   - 推しと秘書の、声を録る台詞は `voiced: true`（`{call}`・`{self}` を含む台詞を除く、すべて）。音声の道筋は書かない（声は部品で、声ごとに録るため）。
3. **関係3つ**（`content/relations.json`）：manager（マネージャー）、partner（相棒）、first_fan（最初のファン）。それぞれ、名前と、AIモデルへの指示（つくり手が利用者をどう位置づけて話すか。3文まで）。ファイルの形は `{ "note": "…"（省いてよい）, "relations": [Relation, …] }`（`Relation` は `packages/contracts/src/parts.ts`）。
4. **男女どちらでも使える台詞にする**：一人称は `{i}` と書く。語尾は、男女どちらの声でも不自然でないものを選ぶ。今ある7つの型の台詞も、この目で読み直し、直すところを報告に書く（直すのは、検査役の了承のあと）。

## 決まり

- [docs/characters/README.md](../docs/characters/README.md) の2を、全部守る。とくに：お金・購入・プランに触れない。来なかったことを責めない。寂しさで引き止めない。人間としての過去を作らない。
- 最初の場面で、AIのつくり手だと名乗る。**ただし、名前は言わない。** 名前は利用者が付けて、会話の窓に出る。声は事前に録るので、名前を入れられない。名前の読み（「なお、って読む」など）も書かない。
- 台詞で使える記号は、`{i}`（一人称）、`{call}`（利用者の呼び方）、`{self}`（つくり手自身の名前）の3つだけ。`{call}` と `{self}` を含む台詞には、声を付けない。名乗りたい台詞は、声のない台詞だけ `{self}` を使う。`{name}` は、呼び方の提案で「利用者の名前」の意味に使うので、台詞には書けない（型の検査で落ちる）。
- 最初の社員（巧）の名前を、ほかの人物が呼ぶのは、よい（固定の人物のため。今ある「巧さんを呼びます」と同じ）。公式の人物（直、宵、芹、澄香、慧、千晴）の名前は、台詞に書かない（試験で落ちる）。
- 1つの台詞は3文まで。台本の役目（尋ねる、決める、見せる、礼を言う）を変えない。
- 好みの質問の選択肢は、得意分野ごとに決まっているものを使う（品目の作りに効くので、型ごとに変えない）。
- 型どうしが、読んで聞き分けられること。語尾を変えただけの型を作らない。

## 出来上がりの条件

- 型18、関係3、台詞が、型の検査を通る。
- 台詞の検査を通る：番号の重複なし、推しの型ごとに3つの得意分野の台詞がそろっている、3文以内、`{call}` と `{self}` を含む台詞に声がない、使っている記号が `{i}`・`{call}`・`{self}` だけ、公式の人物の名前が入っていない、お金・購入・プランに当たる言葉がない、来訪を責める言葉（「どうして来なかった」「寂しかった」「待ってたのに」など）がない。
- 新しい型のそれぞれで、最初の5分の主な道筋の台詞が、話して1分以内（1秒6字で数える）。
- この票は、検査役が確かめて取り込む。検査役は、新しい型の例文と台詞を全部読み、決まりに触れるもの、型どうしで聞き分けられないものを直す。
- 型の番号と役が上の表と合うこと、台詞が3文以内であること、関係3つの番号と指示が3文以内であることは、`packages/contracts/src/content.test.ts` が確かめる（T-028）。話して1分以内は、機械では確かめないので、検査役が数える。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

### 変えたファイル

- `content/personalities/` に11の型を追加（gentle、proud、playful、shy、cool、veteran、chatty、careful、dreamer、rival、mellow）。設定書の7人と同じ項目と深さ（例文10、呼び方3、やらないこと4〜5）。
- `content/relations.json` を追加（manager、partner、first_fan。指示は各3文）。
- `content/fronts/oshi/first-session/lines.json` に205行を追記（推し5型×41行）。既存の123行は変えていない。
- `content/fronts/ceo/first-session/lines.json` に33行を追記（veteran 18行、社員5型×3行）。既存の57行は変えていない。
- `tasks/T-025-personalities.md`（status と、この報告）。
- `packages/contracts`、`*.test.ts`、`script.md` は変えていない。

### 確かめ方

- 型を1つ仕上げるごとに `corepack pnpm --filter @aurora/contracts exec vitest run src/content.test.ts` を実行し、すべて通った（途中は40 passed・6 skipped、relations.json 追加後は41 passed・5 skipped）。
- 最後に `corepack pnpm run gate` を通した。最後の出力は「検査はすべて通りました。」（contracts 139 passed、core 2、web 8、server 40）。
- 最初の5分の主な道筋を12行（meet、intro_1、intro_2、call_ask、call_set、ask、start、fork、done、release、first_coin、bye。得意分野は歌）と置き、1秒6字で数えた。最長は shy の348字・58.0秒、ほかは cool 51.8秒、playful 57.2秒、gentle 55.0秒、proud 50.2秒。1分以内に収まっている。
- 台詞の数は、推し8型×41行、秘書4型×18行、社員6型×3行。

### 残ったこと

- 検査役による、新しい型の例文と台詞の通読、および主な道筋の1分の数え直し。
- 既存7型の台詞と例文は、決まりに照らして読んだが、直していない（下の「見つけたこと」）。直すのは検査役の了承のあと。
- 新しい型には Persona がないため、script.md との一致試験は対象外。script.md は変えていない。

### 置いた仮定

- 「主な道筋」は、場面1〜10で実際に声が流れる12行（上の確かめ方）とし、場面6の80秒の見守りと、答えがあったときだけ言う ask_wait・fork_answered は数えない。
- 社員の3行は craftsman と同じ場面（`work`、`work`、`done`）にし、表情だけ型に合わせて変えた（voiced は書かない）。
- 呼び方の提案は、既存の型と同じく、`{name}` を含む3つを基本にした（cool の3つ目「{name}君」、rival の「先輩」、mellow の「客人」など、相手が選ぶ前提）。
- relations.json には短い note を付けた（スキーマでは任意）。

### 見つけたこと

- `curious_ask_wait_song`（歌の得意分野）が「{i}の好きな景色でいきます」と言っている。歌なら言葉に寄せたほうがよいかもしれない。既存の台詞なので、変えずにここに書く。
- `straight_ask_song` は「言葉とか景色」と両方を聞いている。歌の得意分野では言葉に寄せてもよいかもしれない。
- 既存7型の台詞は、男女どちらの声でも不自然でない語尾だった。straight の male「おれ」、craftsman の「自分」は、見た目の性別で切り替わる前提どおり。
- `cheerful` の callNames は `{name}` を含むものが2つ（「{name}さん」「{name}リーダー」）で、3つ目は「社長」。依頼文の「{name} を含むものを3つ以上」に照らすと足りないが、既存の型で試験は通っている。変えずに報告する。
- `Relation` スキーマ自体には文数の制限がなく、3文までの検査は content.test.ts 側にある。型で縛るかは、型の変更願いとして上げていない（今回は指示が足りたため）。

### 型の変更願い

- なし。

### 外に出る操作

- なし。push、land（取り込み）、公開、送信、支払いはしていない。実行したのは vitest と gate だけ。

### コミット

- e374ade 開始（status を in_progress）
- d6f59e5 gentle / 97d02e4 proud / 36b2d65 playful / 84a4f87 shy / 2a3dde9 cool
- 995facc veteran / 9e3472e chatty / 9a038b3 careful / 84837c2 dreamer / 626e1fa rival / c2bc082 mellow
- 4949b9b relations（このあと、この報告と status を review にするコミット）
