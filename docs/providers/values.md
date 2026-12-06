# 接続先と価格データへ入れる候補値

確認日：2026-11-15。根拠は [確認表](../providers.md)。この票は `content/prices.json` と `content/agencies.json` を変更しません。T-021以降の実際の型へ実装者が写すための値です。以下の項目名は候補の表記で、共通の型を増やす指定ではありません。

## 1. 共通の単位

| 値 | 候補 | 理由・確認日・出どころ |
|---|---:|---|
| `usdJpyBudget` | 150 | 実勢相場ではなく計画上の仮定。2026-11-15。製品の計算規則は docs/06-economy.md の2 |
| `costMarkupNumerator / Denominator` | 5 / 2 | 原価2.5倍の既存方針。2026-11-15。同上 |
| `costMicroUsdScale` | 1,000,000 | 原価1USDを100万単位の整数で保持する既存の `Usage.costMicroUsd`。2026-11-15。packages/contracts/src/ports.ts |
| `energyMilliScale` | 1,000 | 1Eを1000単位の整数で保持する既存方針。2026-11-15。docs/06-economy.md の8 |
| `firstSessionCostCapJpy` | 20 | 初回体験の原価枠。2026-11-15。tasks/T-015の完了条件 |
| `quoteReservePercent` | 20 | 初回の原価計画の余裕という仮定。2026-11-15。実測後に調整 |

トークン単価は `microUSD / 100万tokens`、画像は `microUSD / 課金MP`、Fishは `microUSD / UTF-8 byte`、歌は `microUSD / 秒` または `microUSD / 切り上げ分`。浮動小数の単価を1tokenへ丸めて0にしません。

```text
costMicroUsd = ceil((inputTokens * inputMicroUsdPerMillionTokens
                  + outputTokens * outputMicroUsdPerMillionTokens) / 1_000_000)
imageMicroUsd = ceil(width * height / 1_000_000) * imageMicroUsdPerMegapixel
fishMicroUsd = utf8ByteLength(text) * 15
aceMicroUsd = generatedSeconds * 200
elevenMusicFalMicroUsd = ceil(outputSeconds / 60) * 600_000
quoteEnergyMilli = ceil(costMicroUsd * usdJpyBudget * 5 * 1000 / (1_000_000 * 2))
```

実際の課金単位・最低課金を先に適用します。提供元の実費が応答や請求で分かる場合はその値で確定し、予約額を実費と取り違えません。OpenRouterのチャージ費用を含める場合も、すでに含めた費用にもう一度掛けません。

## 2. `content/agencies.json` に写す候補

全部、口座と実接続の確認前は `enabled:false`。秘密の値はこの表に置きません。

| 役・ID候補 | 提供元・モデル・接続先 | 設定する単価（整数） | 追加条件 | 確認日・公式の出どころ |
|---|---|---|---|---|
| house-primary | DeepInfra / `zai-org/GLM-5.3-Flash` / `https://api.deepinfra.com/v1/openai`（2026-12-07にオーナー決定） | 入力150000、キャッシュ入力30000、出力500000 / 100万tokens | 港の相談20件で、返事・ツール呼び出し・usageを確かめた（T-083）。JSONと契約条件を照合 | 2026-12-06：[GLM](https://deepinfra.com/glm) |
| house-fallback-deepinfra | DeepInfra / `deepseek-ai/DeepSeek-V4.1-Flash` / `https://api.deepinfra.com/v1/openai` | 予約の入力200000、出力600000 / 100万tokens。表示の割引140000 / 420000は終了日未確認なので固定の請求単価にしない | reasoning無効の可否、JSON、usageを接続試験。米国処理は公式説明を根拠とし、契約条件を照合 | 2026-11-15：[価格](https://deepinfra.com/pricing)、[公式文書](https://docs.deepinfra.com)、[データ](https://docs.deepinfra.com/account/data-privacy) |
| house-fallback | Fireworks / `accounts/fireworks/models/deepseek-v4p1-flash` / `https://api.fireworks.ai/inference/v1` | 入力300000、出力1200000 / 100万tokens | US-only/ZDRのアカウント設定と規約本文を確認するまで無効。利用できなければ安い見積もりで別経路へ送らない | 2026-11-15：[API名と価格](https://fireworks.ai/models/deepseek-ai/deepseek-v4p1-flash)、[地域・保管](https://fireworks.ai/solutions/for-enterprise) |
| premium | OpenRouter / 下の16モデル / `https://openrouter.ai/api/v1` | 添付JSONの値は**グローバル一覧の参考値**。呼ぶ経路の価格で見積もり直す | データ利用、モデル規約、提供地域を確認して1モデルずつ有効化。credit購入の5.5%と最低費用を別に記録 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models)、[価格](https://openrouter.ai/pricing) |
| premium-us-option | OpenRouter Business / `https://us.openrouter.ai/api/v1` | credit購入8%。モデル単価は米国内の経路で再取得 | `provider.only`、`data_collection:deny`、`zdr:true`、`allow_fallbacks:false` を対応状況に合わせる。対象がなければ失敗とする | 2026-11-15：[地域](https://openrouter.ai/blog/announcements/us-in-region-routing/)、[設定](https://openrouter.ai/docs/guides/routing/provider-selection) |
| image-standard | fal / `fal-ai/flux/schnell` | 3000 / 課金MP（切り上げ） | 初回は1024×768。人物固定・native alphaを保証しない | 2026-11-15：[料金](https://fal.ai/models/fal-ai/flux/schnell) |
| image-standard-fallback | fal / `fal-ai/fast-lightning-sdxl` | `null`（0にしない） | 動的料金の正規表示を再確認するまで無効 | 2026-11-15：[モデル](https://fal.ai/models/fal-ai/fast-lightning-sdxl) |
| image-quality | fal / `fal-ai/flux-pro/kontext` | 40000 / 枚 | 参照画像を渡す。作品の権利・人物保持・出力を検査 | 2026-11-15：[料金](https://fal.ai/models/fal-ai/flux-pro/kontext) |
| image-quality-fallback | fal / `fal-ai/nano-banana/edit` | 39800 / 枚 | native alphaは未確認 | 2026-11-15：[料金](https://fal.ai/models/fal-ai/nano-banana/edit) |
| music-standard | fal / `fal-ai/ace-step` | 200 / 生成秒 | `tags`、`lyrics`、`duration`。安全検査を有効。日本語の読みを試聴 | 2026-11-15：[API](https://fal.ai/models/fal-ai/ace-step/api)、[料金](https://fal.ai/models/fal-ai/ace-step) |
| music-standard-fallback | fal / `fal-ai/lyria3/pro` | `null`。参考の公式記事は80000 / 生成 | 現行料金、指定秒数の扱いを確かめるまで無効 | 2026-11-15：[モデル](https://fal.ai/models/fal-ai/lyria3/pro/api)、[参考記事](https://fal.ai/learn/tools/best-text-to-music-apis-2026) |
| music-quality | fal / `fal-ai/elevenlabs/music` | 600000 / 出力分、分に切り上げ | 日本語・音楽ライセンス・公開形態を確認。初回の標準から自動で替えない | 2026-11-15：[現行の料金](https://fal.ai/models/fal-ai/elevenlabs/music)、[用途](https://elevenlabs.io/docs/overview/capabilities/music) |
| music-quality-fallback | fal / `fal-ai/minimax-music/v2.6` | `null`。参考の公式記事は150000 / 生成 | 日本語の対応・試聴と現行料金を確認するまで無効 | 2026-11-15：[API](https://fal.ai/models/fal-ai/minimax-music/v2.6/api)、[参考記事](https://fal.ai/learn/tools/best-text-to-music-apis-2026) |
| speech-primary | Fish paid / `s2.1-pro` / `https://api.fish.audio/v1/tts` | 15 / 入力UTF-8 byte | 使用する声のIDと商用権を確認。フリー枠を生産用の原価に使わない | 2026-11-15：[料金](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits)、[API](https://fish.audio/developers/) |
| speech-fallback | ElevenLabs paid / v4 Turbo | 40 / 文字 | APIの正確なmodel_idと声を接続時に確認するまで無効。画面の商品名だけでIDを推測しない | 2026-11-15：[価格](https://elevenlabs.io/pricing/api)、[モデル](https://elevenlabs.io/docs/overview/intro) |
| moderation-primary | OpenAI / `omni-moderation-latest` | 0 / 呼び出し | rate limitとAPI権限は口座で確認。検査失敗時は保留 | 2026-11-15：[公式文書](https://developers.openai.com/api/docs/guides/moderation) |
| moderation-fallback | Azure AI Content Safety / Text、Image | 無料枠内0。Standardは `null` | 月5000テキストレコード＋5000画像。無料枠の上限で停止、有料へ自動変更しない | 2026-11-15：[価格](https://azure.microsoft.com/en-us/pricing/details/content-safety/) |

16モデルの値は [openrouter-models-2026-11-15.json](openrouter-models-2026-11-15.json)。入力・出力の単価を整数で保持しています。表示名、モデルID、接続先、思考の有無は別の値です。「JSON対応の提供元がある」ことと、実際に選んだ経路がJSONを守ることを分けます。

## 3. `content/prices.json` に写す候補

以下は**媒体だけの下限**です。文章・検査用分類など有料作品の付随原価を加算してから予約額を決めます。無料会話や無料枠の原価まで、この価格だけで回収できるという計算ではありません。

| 品目と条件 | 媒体原価（microUSD） | 為替150円・2.5倍による候補 | 既存の仮値との差 | 確認日・公式の出どころ |
|---|---:|---:|---|---|
| 標準の絵、1024×768以下、1MP課金 | 3000 | 2000 milliE＝2E | 仮値2Eに対応。正方形1024なら2MPなので3000 milliE＝3E以上 | 2026-11-15：[schnell](https://fal.ai/models/fal-ai/flux/schnell) |
| 高品質の絵、Kontext Pro 1枚 | 40000 | 15000 milliE＝15E | 仮値8Eでは粗利60%に届かない | 2026-11-15：[Kontext](https://fal.ai/models/fal-ai/flux-pro/kontext) |
| 標準の歌、45秒 | 9000 | 4000 milliE＝4E | 初回の短い版。付随原価と無料枠は別 | 2026-11-15：[ACE-Step](https://fal.ai/models/fal-ai/ace-step) |
| 標準の歌、90秒 | 18000 | 7000 milliE＝7E | 媒体単体では仮値15E以内 | 2026-11-15：[ACE-Step](https://fal.ai/models/fal-ai/ace-step) |
| 標準の歌、180秒 | 36000 | 14000 milliE＝14E | 付随原価を足すと15Eを超える場合があるので、15E固定で約束しない | 2026-11-15：[ACE-Step](https://fal.ai/models/fal-ai/ace-step) |
| 高品質の歌、Eleven fal、90秒 | 1200000 | 450000 milliE＝450E | 仮値60Eを置き換える必要あり。初回では使わない | 2026-11-15：[Eleven fal](https://fal.ai/models/fal-ai/elevenlabs/music) |
| 高品質の歌、Eleven fal、180秒 | 1800000 | 675000 milliE＝675E | 同上 | 2026-11-15：[Eleven fal](https://fal.ai/models/fal-ai/elevenlabs/music) |
| その場の声、Fish、1行50日本語字まで（150bytesの仮定） | 2250 | **900 milliE＝0.9E**（表示を0.1E単位に丸める） | 仮値0.5Eから変更候補。実際はバイト数の上限でも検査する | 2026-11-15：[Fish](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits) |

priceが `null`、未対応、または見積もりに必要な単位が足りない候補は有料操作の一覧に出さず、呼びません。控えへ替えた結果値段が上がる場合は予約し直す前に明示します。

既存の全品目の仮値を、媒体単体の表だけで一括置換しません。特に4コマ、絵本、スタンプ、MVは枚数・長さ・参照の数で原価を積む必要があります。新しい共通の型は変更していません。

## 4. 初回体験の計算用の値

```json
{
  "checkedOn": "2026-11-15",
  "usdJpyBudget": 150,
  "reservePercent": 20,
  "textInputTokensTotal": 20000,
  "textOutputTokensTotalIncludingReasoning": 8000,
  "textReserveInputMicroUsdPerMillionTokens": 200000,
  "textReserveOutputMicroUsdPerMillionTokens": 600000,
  "speechJapaneseCharactersTotal": 250,
  "speechUtf8BytesAssumption": 750,
  "speechMicroUsdPerByte": 15,
  "coverWidth": 1024,
  "coverHeight": 768,
  "coverMicroUsdPerRoundedMegapixel": 3000,
  "oshiSongSeconds": 45,
  "songMicroUsdPerSecond": 200,
  "oshiCostMicroUsd": 32050,
  "ceoCostMicroUsd": 23050,
  "oshiJpyWithReserve": 5.769,
  "ceoJpyWithReserve": 4.149
}
```

円の小数は調査報告の比較値です。実装時の台帳は整数を使います。JSON中の `*Assumption`、為替、回数・長さの枠は見積もりの仮定で、提供元が保証した使用量ではありません。T-032等の接続後に実usageへ置き換えます。

## 5. 調査で確定していない値

| 対象 | 入れる値と扱い | 確認日・公式の出どころ |
|---|---|---|
| 応答時間・日本語品質 | `null`。同じ入力で測るまで数値を推測しない | 2026-11-15：[DeepInfra](https://deepinfra.com/deepseek-ai/DeepSeek-V4.1-Flash)、[Fish](https://fish.audio/developers/) |
| 声の実IDと権利 | 未設定、無効。採用声ごとの出どころを残す | 2026-11-15：[Fish声ライブラリ](https://fish.audio/voice-library/)、[Elevenモデル](https://elevenlabs.io/docs/overview/intro) |
| Stripe Product/Price/Domain ID | 未設定。鍵と同様、今ある値を調査から作らない | 2026-11-15：[商品](https://docs.stripe.com/products-prices/manage-prices)、[ドメイン](https://docs.stripe.com/payments/payment-methods/pmd-registration) |
| OpenAIの契約枠持ち込み | `enabled:false`、`applicationStatus:unverified`。申請した・通ったとは記録しない | 2026-11-15：[正式な申請先](https://developers.openai.com/siwc/request-client-id) |
| 立ち絵のモデル決定・秒数 | この票からは入れない。T-022の実測を待つ | 2026-11-15：[候補モデル](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)、tasks/T-022 |
