---
id: T-013
title: データの読み込みと、最初のデータ
model: deepseek
wave: 1
status: in_progress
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
