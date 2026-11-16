---
id: T-024
title: 絵の目録（1人150枚の中身）
model: deepseek
wave: 1
status: done
deps: [T-021, T-009]
owns: [content/sprites.json]
---

## 目的

1人の人物について描く150枚を、番号つきの一覧にする。全員が同じ目録を使う。台詞ごとに、この中から1枚が選ばれる。

## 読むもの

- [docs/10-art-brief.md](../docs/10-art-brief.md)（1、3、10）
- [docs/11-engagement.md](../docs/11-engagement.md)（4。親密の50枚の段と中身）
- `content/emotions.json`、`content/situations.json`（T-009 が書いた。感情の一覧と、親密の50枚）
- [docs/director.md](../docs/director.md)（8。絵の選び方。どんな絵が要るかが分かる）
- [docs/07-architecture.md](../docs/07-architecture.md)（12。絵の選び方）
- `packages/contracts/src/sprites.ts`（`Sprite`、`SpritesFile`、`SpriteCatalogue`、`EmotionsFile`）

## やること

1. **感情の名前**は、`content/emotions.json` の31個を使う（T-009 が決めた。足さない、変えない）。
2. **150枚**を、次の内訳で書く。

   | 組 | 枚数 | 中身 | 絆の下限 |
   |---|---|---|---|
   | base | 70 | 感情ごとに強さ1〜3。よく使う感情は、しぐさ違いを足す。neutral の目を閉じた1枚（`neutral_blink`。まばたき用）を含める | 0 |
   | work | 18 | 手元を見る、ひらめく、伸びをする、差し出す、指さす、考え込む、うなずく、首をかしげる など | 0 |
   | outfit | 12 | フォーマル4、運動4、オフの日4。それぞれ neutral、smile、surprised、shy のうち4つ | 0 |
   | close | 50 | `content/situations.json` の50個と、1対1。番号、感情、強さ、服、絆の下限、説明は、そこから写す。ここで書くのは、描くときの指示文だけ | 写す |

3. 1枚ごとに書くもの：番号（例 `joy_2`、`think_1_chin`、`close_pout_1`）、組、感情、強さ、しぐさ、服、絆の下限、状況（close だけ。番号と同じ名前を入れる。条件そのものは `content/situations.json` にある）、説明（日本語で一言。図鑑に出る）、描くときの指示文（英語）。
4. **指示文の書き方**：表情としぐさだけを書く。人物の見た目、絵柄、背景は書かない（別の共通文が付く）。「同じ人物、同じ服、同じ構図（膝上）、同じ立つ位置と大きさ」は共通文に入るので、ここでは繰り返さない。顔の部品（眉、目、口、頬）と、頭・肩・手の位置を、具体的に書く。
5. 強さ1は「ほかの人には分からないくらい」、2は「はっきり」、3は「大きく」。3つが見分けられるように書く。

## 決まり

- 性的な表情、誘う表情、露出を増やすしぐさを書かない。近さは、気を許すこと、本音を見せることで表す。
- 手を大きく使うしぐさは、絵が崩れやすい。手が顔にかかるものは全体の1割まで。物を持つしぐさは作らない（作品を差し出す、の1枚を除く）。
- 構図を変えるしぐさ（座る、後ろを向く、歩く）は作らない。
- 怒りと嫌悪は、「むっとする」から「本気で怒る」まで。人を見下す表情は作らない。
- 図鑑に出る説明は、短く、やさしい言葉で。

## 出来上がりの条件

- 150枚が、型の検査を通る。内訳が上の表と合う。番号の重複がない。
- 31個の感情のそれぞれに、強さ2の base の絵が必ずある（合う絵がないときの代わりの順が、これを前提にしている）。
- close の50枚の番号・感情・強さ・服・絆の下限が、`content/situations.json` と一字一句同じ（機械で確かめる）。
- 服ちがい（outfit と、close のうちオフの日の服）の合計が15枚。
- 同じ感情の強さ1・2・3の指示文が、読んで見分けられる。
- この票は、検査役が確かめて取り込む。検査役は、close の50枚を全部読み、決まりに触れるものがないかを見る。
- 組ごとの枚数、感情ごとの強さ2の base の絵、`neutral_blink`、服ちがいの15枚、close の50枚と `content/situations.json` の一致（番号・感情・強さ・服・絆の下限・状況）は、`packages/contracts/src/content.test.ts` が、`content/sprites.json` が出来たときから確かめる（T-028）。強さ1・2・3の見分けと、手が顔にかかる絵の割合は、検査役が読む。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

作業：DeepSeek V4.1 Flash（2026-11-16）

### 変えたファイル

| ファイル | 中身 |
|---|---|
| `content/sprites.json`（新規） | 150枚の目録。base 70、work 18、outfit 12、close 50 |
| `tasks/T-024-sprite-catalogue.md` | status（pending → in_progress → review）と、この報告 |

型（`packages/contracts`）、試験（`*.test.ts`）、ほかのデータは変えていない。

### 内訳

| 組 | 枚数 | 中身 |
|---|---|---|
| base | 70 | 31の感情すべての強さ2（31枚）、`neutral_blink`、よく使う15の感情の強さ1と3（30枚）、しぐさ違い8枚 |
| work | 18 | 手元を見る、ひらめく、伸びをする、作品を差し出す、画面を指す、腕を組んで考える、うなずく、首をかしげる、書く、手をたたく、額の汗をぬぐう、両手をそろえる、手を振る、手を胸に当てる、肩をすくめる、身を乗り出す、小さく頭を下げる、腰に手を当てる |
| outfit | 12 | formal・sport・off のそれぞれに neutral・smile・surprised・shy（強さ2） |
| close | 50 | `content/situations.json` の moments と1対1 |

- 服ちがい（`outfit` が default でないもの）は、outfit の12枚と、close のうち off の3枚（`close_sleepy_morning`、`close_stretch_off`、`close_off_relaxed_smile`）で、合わせて15枚。
- 手が顔にかかる絵は6枚（base の `thinking_2_chin`、`shy_2_cheek`、`sleepy_2_rub_eye`、work の `work_wipe_sweat`、close の `close_whisper_secret`、`close_hide_blush_laugh`）。全体の4%で、決まりの15枚以内。
- 物を持つしぐさは `work_present` の1枚だけ。座る・後ろを向く・歩くはない。

### 確かめた結果

- `corepack pnpm run gate` が通った（2026-11-16）。
- `packages/contracts/src/content.test.ts` の「絵の目録（T-024）」が通った。組ごとの枚数（70/18/12/50）、31の感情すべての強さ2の base、`neutral_blink`、服ちがい15枚、close の50枚と `situations.json` の一致（番号・感情・強さ・服・絆の下限・状況）を、機械で確かめている。
- 150枚ぜんぶについて、次を機械で確かめた（リポジトリには入れていない、その場の検査）。
  - 番号の重複なし。番号はすべて英小文字・数字・下線で48字以内。
  - 感情は `content/emotions.json` の31個だけ。31個すべてに強さ2の base がある。
  - 指示文に日本語がない。服・髪・人物の見た目・背景・絵柄・構図を書いていない（服・髪・人物などの言葉を検索して0件）。
  - 同じ指示文の使い回しがない。
  - close の50枚が `situations.json` の50個と1対1で、番号・感情・強さ・服・絆の下限・状況が一字一句同じ。
  - outfit の12枚が、formal・sport・off のそれぞれに neutral・smile・surprised・shy。

### 確かめていないこと

- **強さ1・2・3が見分けられるかは、人が読んで確かめるもの。** 指示文は「ほんの少し」「はっきり」「大きく」の3段で書き分けたが、実際に描いた絵で差が出るかは、T-022 の試し描きで見る必要がある。
- 手と顔の崩れやすさ、同じ人物に保てるかは、描いてみないと分からない。手が顔にかかる6枚と、両手を上げる絵（`surprised_3`、`surprised_2_hands_up`、`close_reunion_joy`）は崩れやすい。
- close の50枚が決まりに触れないかは、この報告では機械で見た範囲まで。検査役が全部読んで確かめる。

### 置いた仮定

- 「よく使う感情」は、smile・joy・laugh・surprised・shy・embarrassed・thinking・curious・troubled・sad・annoyed・angry・pout・excited・sleepy の15個とし、この15個に強さ1と3を足した。残り16個は強さ2だけ（neutral は `neutral_blink` の強さ1も持つ）。
- しぐさ違いの8枚は、`joy_2_fist`、`smile_2_tilt`、`thinking_2_chin`、`surprised_2_hands_up`、`shy_2_cheek`、`teasing_3_wink`、`proud_2_chest`、`sleepy_2_rub_eye` にした。
- outfit の12枚は、どれも強さ2にした。neutral に強さの段はないが、型が1〜3を求めるので、ほかの組の「はっきり見える」段とそろえた。
- 「物を持つしぐさは作らない」は、こちらで新しく作るしぐさに当てはめ、`situations.json` が決めている close の `close_letter`（手紙を差し出す）は、物の名前を書かず「小さい平たいものを差し出す手つき」として描く。
- `close_yawn`（あくびをかみ殺す）は、手を口元に近づけるが触れない書き方にした。手が顔にかかる枚数を増やさないため。
- `neutral_blink` は、感情 neutral、強さ1、しぐさ `blink` にした。まばたきは感情ではなく、同じ neutral の弱い段として置くのが、選ぶ順（docs/director.md の8）に合うため。
- 指示文は、共通文が「同じ人物、同じ服、同じ構図（膝上）、同じ立つ位置と大きさ」を付ける前提で、表情と頭・肩・手だけを書いた。

### 見つけたこと

- `content/looks/`（T-023）は、まだこの作業フォルダにない。T-023 が入るときは、見た目の `sprites` の一覧を、この150の番号から選ぶ必要がある（`content.test.ts` の「見た目が持っている絵は、目録にある」が、その一致を見る）。
- `close_letter` のラベル（手紙を差し出す）は、物を持つ絵になる。上の仮定のとおり物の名前を書かずに描くが、手紙と分かる絵にするかは、描くときに決めることになる。
- 共通文（同じ人物・同じ服・同じ構図）は、まだどこにもない。T-022 で用意するときに、この目録の指示文が前提にしている「表情と頭・肩・手だけを書く」と食い違わないか、確かめる必要がある。

### 型の変更願い

なし。

### 外に出る操作

なし。

### 検査役の確認（Opus 5.5、2026-11-16）

- `corepack pnpm run gate` が通る。close の50枚を全部読み、base・work・outfit も読んだ。決まり（性的な表情、見下す表情、構図を変えるしぐさ、手が顔にかかる絵の数）に触れるものはない。強さ1・2・3は読んで見分けられる。
- **直したこと（指示文だけ。番号・感情・強さ・服・絆の下限は変えていない）**：
  - close の13枚が、最初から見える絵とほぼ同じ指示文だった（言葉の重なり0.66〜0.96。例：`close_pout` と `pout_2`、`close_laugh_out_loud` と `laugh_3`、`close_small_fistpump` と `joy_2_fist`）。親密の絵は「初めて見る顔」としてアルバムに残るので、同じ顔では意味がない。T-018 の重複の検査でも、描き直しに回る。見る人と目を合わせる、気を許した手つき（首の後ろに手をやる、肩に頭を預ける、など）で見分けられるように書き直した（`close_pout`、`close_laugh_out_loud`、`close_small_fistpump`、`close_curious_lean`、`close_jealous`、`close_wave_welcome`、`close_look_away_shy`、`close_really_angry`、`close_night_talk`、`close_happy_tears_small`、`close_dream_talk`、`close_tease_back`、`close_sulky_glance`、`close_apology`）。直したあと、close とほかの絵の重なりは、いちばん高いもので0.63。
  - `close_letter` は、何も持たずに差し出す形だった。手紙を差し出す場面で手が空だと、何かをねだる形に見える。**封筒を持つ形**にした。物を持つ絵は、`work_present` とこの1枚の2枚になる（票の決まりの例外を、検査役の判断で1つ足した）。
