---
id: T-010
title: 人物の設定書と、最初の5分の台本
model: fable
wave: 1
status: in_progress
deps: []
owns: [content/personas/**, content/fronts/oshi/first-session/**, content/fronts/ceo/first-session/**, docs/characters/**, docs/02-oshi.md, docs/10-art-brief.md]
---

## 目的

推し3人、秘書3人、最初の社員の人物を決め、両方の入口の「最初の5分」を、台詞の一つひとつまで書く。絵と声を作る人が、これを見て作れるようにする。

## 読むもの

- [docs/01-product.md](../docs/01-product.md)、[docs/02-oshi.md](../docs/02-oshi.md)、[docs/03-ceo.md](../docs/03-ceo.md)
- [docs/10-art-brief.md](../docs/10-art-brief.md)
- `packages/contracts/src/catalogue.ts`（Persona、ScriptedLine）

## やること

1. **設定書**（`docs/characters/<名前>.md`）：名前と読み、年齢（18歳以上）、見た目（髪、服、持ち物、主の色。絵の指示文にそのまま写せる書き方）、一人称、口調（例文10）、性格の芯、夢、弱み、好きなもの、苦手なもの、呼び方の提案3つ、声の方向（高さ、速さ、質感）、やらないこと。
2. **データ**（`content/personas/*.json`）：設定書を Persona の形に写す。
3. **最初の5分の台本**（入口ごと）：時刻、場面、台詞、表情、声の有無、選択肢、作る品目。利用者が何を選んでも、5分で発表まで着く。
   - 「支える」：出会いの一言（3人分）、自己紹介、呼び方の提案、質問1つ、作り始め、分かれ道、完成、発表、反応を読む、別れ際。
   - 「率いる」：秘書の登場（3人分）、呼び方の提案、提案カード、最初の社員、途中の報告、完成、発売、評、次の提案、別れ際。
4. **事前に録る台詞の一覧**：声を付ける台詞を、ファイル名つきで並べる。
5. 既存の作品の人物に似せない。名前、見た目、口癖を、検索して重なりがないか確かめる。

## やらないこと

- 絵と声を作ること（オーナーと T-014、第2波の声の票）。

## 出来上がりの条件

- 6人と最初の社員の設定書とデータがあり、データが型の検査を通る。
- 台本を声に出して読んで、5分に収まる。
- 台本のどこにも、購入・お金・課金の話がない。確認を求める台詞は、分かれ道の1回だけ。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
