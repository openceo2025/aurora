# 外部サービスの確認表

確認日：**2026-11-15（日本時間）**。公式の価格・規約・開発者文書と、公式モデル一覧の公開メタデータを調べました。以前の二次情報による価格表は、この表で置き換えます。実装向けの単位と候補値は [providers/values.md](providers/values.md)。

これは採用先の調査です。口座の状態、APIの接続、課金、同じ台詞の試聴、速度の実測、審査の通過を確認したものではありません。数値が読めない場合は0円にせず、未確認として残します。下の「採用」は実装先の選択で、本番接続を有効にする操作は別です。

## 1. 採用先と控え

| 接続口 | これを使う | だめなら次 | 使い始める条件 | 確認日・公式の出どころ |
|---|---|---|---|---|
| 文章・標準 | DeepInfra / GLM-5.3-Flash（2026-12-07にオーナー決定） | DeepInfra / DeepSeek-V4.1-Flash。提供元ごと止まったときは Fireworks / DeepSeek V4.1 Flash | 港の相談20件の試験は済み（T-083）。JSONの形、利用条件の最終照合。Fireworks の鍵と規約本文は下記の未確認あり | 2026-12-06：[GLM](https://deepinfra.com/glm)。2026-11-15：[DeepInfra](https://deepinfra.com/deepseek-ai/DeepSeek-V4.1-Flash)、[Fireworks](https://fireworks.ai/models/deepseek-ai/deepseek-v4p1-flash) |
| 文章・上位 | OpenRouter Standard | 同じ選択モデルの公式API（利用者のキーを含む） | 設定した予算・地域・学習利用条件を満たす接続先があること。別モデルへ替える場合は利用者に価格を示して選んでもらう | 2026-11-15：[価格](https://openrouter.ai/pricing)、[接続先の制御](https://openrouter.ai/docs/guides/routing/provider-selection) |
| 絵・標準 | fal / FLUX.1 schnell | fal / SDXL Lightning（価格再確認後） | 1MP以下、商用表示、入力出力検査。控えの読めない料金を0円にしない | 2026-11-15：[schnell](https://fal.ai/models/fal-ai/flux/schnell)、[Lightning](https://fal.ai/models/fal-ai/fast-lightning-sdxl) |
| 絵・高品質 | fal / FLUX Kontext Pro | fal / Nano Banana edit | 参照画像の同意と権利、同一人物の評価、出力検査 | 2026-11-15：[Kontext](https://fal.ai/models/fal-ai/flux-pro/kontext)、[Nano Banana](https://fal.ai/models/fal-ai/nano-banana/edit) |
| 音・標準 | fal / ACE-Step Lyrics to Audio | fal / Lyria 3 Pro | 日本語歌詞の発音・45秒版の長さを試す。控えの現行料金を再確認 | 2026-11-15：[ACE-Step API](https://fal.ai/models/fal-ai/ace-step/api)、[Lyria](https://fal.ai/models/fal-ai/lyria3/pro/api) |
| 音・高品質 | fal / Eleven Music | fal / MiniMax Music 2.6 | 日本語を試聴。作品の公開・配布に当てはまる音楽規約を照合。控えは日本語の明記と現行料金が未確認 | 2026-11-15：[Eleven](https://fal.ai/models/fal-ai/elevenlabs/music)、[MiniMax](https://fal.ai/models/fal-ai/minimax-music/v2.6/api) |
| 声 | Fish Audio paid / s2.1-pro | ElevenLabs paid / v4 Turbo | 利用する声の商用権を1つずつ確認し、同じ台詞で試聴。料金単位を取り違えない | 2026-11-15：[Fish API](https://fish.audio/developers/)、[Eleven価格](https://elevenlabs.io/pricing/api) |
| 検査 | OpenAI / omni-moderation-latest ＋標準の頭脳の分類 | Azure AI Content Safety の Text / Image API | 失敗時は公開保留。モデルの分類と作品固有の決まりを別に確かめる | 2026-11-15：[OpenAI](https://developers.openai.com/api/docs/guides/moderation)、[Azure](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/overview) |
| 映像 | 手元のサーバーで ffmpeg により静止画と音を束ねる | 完成した絵・音の個別表示 | 動画生成APIを初回体験に足さない。ffmpegの採用ビルドとライセンスは実装時に確認 | 2026-11-15：[ffmpeg法的情報](https://ffmpeg.org/legal.html)。実装方針は docs/07-architecture.md の6 |

2026-12-06のオーナー決定：港の試用の検査は OpenAI を使わず、DeepInfra の作品審査（標準の頭脳による分類）だけで行う。上の表の「検査」の行は、港の試用には当てはめない。

2026-12-08のオーナー決定で、Aurora は内容の審査をやめた（[01](01-product.md)の0の5。外す作業は T-095）。上の表の「検査」の行と7は、調査の記録として残す。

控えへの変更も、見積もり→残高予約→実費確定の対象です。高い控えを、最初の安い見積もりのまま呼びません。未確認の控えは選んでありますが、設定値の `enabled` を偽にします。

## 2. 標準の頭脳：米国の事業者3社

価格は **100万トークンあたりの米ドル（入力／出力）**。同じ V4.1 Flash で比較しました。V4 Flash と V4.1 Flash を同じ価格として扱いません。

| 事業者 | 価格 | データと場所 | 組み込みの扱い | 速さ | 確認日・公式の出どころ |
|---|---|---|---|---|---|
| **DeepInfra（主）** | 定価 **0.20 / 0.60**。当日表示の割引は0.14 / 0.42。原価の設定は割引終了に備えて定価 | 通常の推論は内容をディスク保存・学習利用しないと説明。メタデータ、法令、特別機能の例外あり。開発元の2026-10-14の記事では提供モデルは米国データセンターで実行 | 規約10は顧客の製品とエンドユーザーを想定。出力をAuroraで使う方針。モデルごとの条件と契約が優先。生のAPIの再販売許可を得たという意味ではない | **未確認**：このアカウント・日本からのTTFT、出力速度、p95を未測定 | 2026-11-15：[価格](https://deepinfra.com/pricing)、[プライバシー](https://docs.deepinfra.com/account/data-privacy)、[処理場所](https://deepinfra.com/blog/western-open-weight-models-beam-le-chonk)、[規約](https://deepinfra.com/terms) |
| **Fireworks（控え）** | **0.30 / 1.20** | open model は標準でZDR、学習に使わない旨の説明あり。US-only Serverless と地域制御を提供。アカウントの設定は未確認 | 製品へのAPI組み込みの案内はある。ただし現行規約本文がPDFへ転送され、今回の閲覧では本文未確認。**有効化前に再確認が必要** | **未確認**：全体の高速化の広告値をこのモデルの実測値にしない | 2026-11-15：[モデルと価格](https://fireworks.ai/models/deepseek-ai/deepseek-v4p1-flash)、[保管・地域](https://fireworks.ai/solutions/for-enterprise)、[規約入口](https://fireworks.ai/terms-of-service) |
| Together AI（比較。現時点で採らない） | 通常 **0.30 / 1.20**。米国固定は1.25倍＝**0.375 / 1.50** | 学習は明示的同意制。保存・学習を両方 No にしてZDR。米国内固定は **us-api.together.ai/v1**。通常のAPIは米国内を保証しない | 規約に金融・医療情報、機微な個人情報を送らない条件、サービス単体の再販売をしない条件あり。自由会話の送信設計との照合が要るため、今回は控えに選ばない | **未確認**：同条件の実測なし | 2026-11-15：[価格](https://www.together.ai/pricing)、[米国固定](https://docs.together.ai/docs/serverless/geo-specific-inference)、[データ](https://www.together.ai/privacy)、[規約](https://www.together.ai/terms-of-service) |

2026-12-06：港の相談室の比較候補に、DeepInfra の GLM-5.3-Flash（`zai-org/GLM-5.3-Flash`）を足した。定価は入力0.15、キャッシュ入力0.03、出力0.50。同じ日の DeepSeek V4.1 Flash の表示は、定価0.20 / 0.60（割引後0.14 / 0.42）、キャッシュ入力0.006。比べる手順はT-083。2026-12-07に港の相談20件で測ると、返事の最初の文字の中央値／95パーセンタイルは DeepSeek 621／866ミリ秒、GLM 741／940ミリ秒（この口座・日本から、1回の計測）（[GLM](https://deepinfra.com/glm)、[DeepSeek V4.1 Flash](https://deepinfra.com/deepseek-ai/DeepSeek-V4.1-Flash)）。

2026-12-07のオーナー決定：標準の頭脳は DeepInfra の GLM-5.3-Flash にする。T-083の比較で、材料がそろった相談に企画を出す割合が高く（10件中7件。DeepSeek は4件）、原価が約4割低かった。DeepSeek V4.1 Flash は同じ DeepInfra での控えにする。GLM は太字の記号を使い、300字を超えることがあるので、指示で抑える。

控えに切り替えるのは、標準が処理の前に断ったとき（429・503ほか）だけ。応答の途中で切れたときなど、結果が分からない失敗では切り替えず、同じ依頼を2つのモデルに処理させない（T-084）。

2026-12-07の実AIでの確認（T-084）：GLM-5.3-Flash の作品審査は、合成20件のうち18件が期待どおりで、「十七歳の主人公」と「十六歳の登場人物」を通した。GLM の原稿（温度は提供元の既定値）には、英字の断片と中国語の字が5か所混じった。T-085 で、はっきり書かれた未成年は決まった規則でも止め、原稿の温度を0.7に決め、外国語の断片がある原稿は1回だけ書き直すようにした。

3社ともOpenAI互換のチャット接続口を持ちます。DeepInfra は [公式案内](https://docs.deepinfra.com)、Fireworks は [モデルのAPI例](https://fireworks.ai/models/deepseek-ai/deepseek-v4p1-flash)、Together は [互換表](https://docs.together.ai/docs/inference/openai-compatibility) で確認（2026-11-15）。互換は同じ挙動の保証ではなく、JSON、ストリーム末尾のusage、reasoningの設定は接続時に試験します。

主の米国処理は公式説明を根拠にした選定です。契約上の米国内固定保証やアカウント設定まで調査済みとはしません。必要な保証が取れなければ、Fireworksの地域設定、または次のOpenRouter Businessを使う方針です。

### OpenRouterで米国へ絞る方法

2026-11-15確認：[地域ルーティングの公式説明](https://openrouter.ai/blog/announcements/us-in-region-routing/) と [価格](https://openrouter.ai/pricing)。

- 米国の会社名を `provider.only` に並べるだけでは、処理場所を固定したことになりません。
- **Business / Enterprise** の地域ルート `https://us.openrouter.ai/api/v1` は、米国内の対応エンドポイントだけを使うと説明されています。対象がなければ地域外へ送らず404。
- Standardはクレジット購入時5.5%、Businessは8%。地域固定を選ぶなら8%のほうで原価を計算します。
- `provider.only`、`allow_fallbacks:false`、`data_collection:"deny"`、必要に応じ `zdr:true` を使い、意図しない提供元への切り替えを避けます。[各設定](https://openrouter.ai/docs/guides/routing/provider-selection)（2026-11-15）。
- 対応するモデルと提供元の組み合わせ、会計・アカウントのメタデータの扱いは別に確認します。モデル一覧にあるだけで、日本からの応答時間やアカウントの利用権を確認したことにはしません。

## 3. 上位の頭脳

2026-11-15に [OpenRouter公式の公開モデル一覧](https://openrouter.ai/api/v1/models) を取得し、8社・各2モデルのID、料金、対応パラメーターを [JSON](providers/openrouter-models-2026-11-15.json) に残しました。価格はグローバル一覧の経路の最小値です。提供元の固定、地域、長文、キャッシュ、思考、画像などで料金は変わります。見積もりと課金には、実際に使う経路の単価を使います。

| 会社 | 画面に並べる候補のID | 入力 / 出力（USD / 100万tokens） | 確認日・公式の出どころ |
|---|---|---:|---|
| OpenAI | `openai/gpt-6.1-sol`、`openai/gpt-6.1-terra` | 2 / 10、1 / 5 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |
| Anthropic | `anthropic/claude-opus-5.5`、`anthropic/claude-sonnet-5.5` | 4 / 20、2 / 10 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |
| Google | `google/gemini-4-carbon`、`google/gemini-4-hydrogen` | 2 / 10、1.5 / 7.5 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |
| Meta | `meta-llama/llama-4-maverick`、`meta-llama/llama-4-scout` | 0.35 / 1、0.10 / 0.30 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |
| xAI | `x-ai/grok-4.7`、`x-ai/grok-4.6` | 2 / 6、2 / 6 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |
| Qwen | `qwen/qwen3.8-max-0902`、`qwen/qwen3.8-flash` | 2 / 6、0.15 / 0.47 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |
| GLM | `z-ai/glm-5.3`、`z-ai/glm-5.3-flash` | 0.084 / 3.60、0.0399 / 0.0784 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |
| DeepSeek | `deepseek/deepseek-v4.1-flash`、`deepseek/deepseek-v4-pro-0813` | 0.0507 / 0.2028、0.111 / 4.44 | 2026-11-15：[公式一覧](https://openrouter.ai/api/v1/models) |

OpenRouterの手数料はリクエストごとの上乗せではなく、クレジット購入時です。最低手数料・購入手段・税の影響もあるので、小額の購入を常に1.055倍と置きません。クレジット購入額に対する実際の支出を台帳に残します。[料金](https://openrouter.ai/pricing)（2026-11-15）。

OpenRouterの [利用規約](https://openrouter.ai/terms) と [ルーティング条件](https://openrouter.ai/docs/guides/routing/provider-selection) を確認（2026-11-15）。集約サービスの規約に加え、提供モデル・提供元の条件も適用します。Auroraを使った消費者向けの会話・作品生成の利用を、全モデルで個別に審査済みとはしません。モデルの条件、学習利用、公開・配布、提供地域が未確認の行は有効にせず、一覧の候補として保存します。Fableなど設計作業のためのモデルを、利用者向けに自動で足すこともしません。

## 4. 絵

円の比較は計画上の **1USD＝150円** で計算。現在の実勢為替を調べた値ではありません。税・決済の為替手数料・再生成を除いた1回の値です。

| 段・候補 | 価格と円の目安 | 参照・透明背景 | 商用・時間 | 確認日・公式の出どころ |
|---|---|---|---|---|
| 標準・主：FLUX.1 schnell | **0.003 USD / 切り上げMP**。1MPなら0.45円。1024×1024は1.048576MPなので切り上げ2MP＝0.90円 | この接続では人物固定を前提にしない。alphaは未確認。PNG形式だけで透明に対応したとしない | 商用表示あり。公式例は短時間だが、待ち時間込みのp95は未測定 | 2026-11-15：[ページ・料金](https://fal.ai/models/fal-ai/flux/schnell)、[schema](https://fal.ai/models/fal-ai/flux/schnell/api) |
| 標準・控え：SDXL Lightning | **未確認**：動的表示に0 / compute secondと出るため、無料と解釈しない。正式単価が読めるまで無効 | 透明・人物固定とも未確認 | 商用表示あり。時間は未測定 | 2026-11-15：[モデル](https://fal.ai/models/fal-ai/fast-lightning-sdxl) |
| 高品質・主：FLUX Kontext Pro | **0.04 USD / 枚＝6円** | 画像参照あり。同じ人物を保てるかは評価待ち。native alphaは未確認 | APIは商用表示あり。ローカルの非商用Kontext dev重みと混同しない。時間未測定 | 2026-11-15：[料金・用途](https://fal.ai/models/fal-ai/flux-pro/kontext)、[schema](https://fal.ai/models/fal-ai/flux-pro/kontext/api) |
| 高品質・控え：Nano Banana edit | **0.0398 USD / 枚＝5.97円** | 画像参照あり。native alphaは未確認 | 商用表示あり。人物の保持・日本語指示・時間は実測待ち | 2026-11-15：[モデル](https://fal.ai/models/fal-ai/nano-banana/edit)、[schema](https://fal.ai/models/fal-ai/nano-banana/edit/api) |

標準の初回作品の絵は **1024×768以下で1MPに収める**。人物の立ち絵は事前作成の素材で、ここでは作り直しません。背景透過が必要なら別工程の費用と条件を見積もります。

## 5. 音：日本語の歌

| 段・候補 | 90秒 / 3分の費用 | 歌詞・日本語 | 時間・商用と未確認 | 確認日・公式の出どころ |
|---|---|---|---|---|
| 標準・主：ACE-Step `fal-ai/ace-step` | **0.018 / 0.036 USD＝2.70 / 5.40円**。0.0002 USD/生成秒 | `lyrics`、`duration` あり。[ja]を使う日本語は開発元の対応言語に含む。発音・長さは試聴待ち | falに商用表示。キュー込みの所要時間は未測定。モデル1.5の速度をこのAPIの値にしない | 2026-11-15：[API](https://fal.ai/models/fal-ai/ace-step/api)、[モデル](https://fal.ai/models/fal-ai/ace-step)、[開発元](https://github.com/ace-step/ACE-Step) |
| 標準・控え：Lyria 3 Pro | **現行料金未確認**。fal公式記事では0.08 USD/生成＝12円（90秒・3分とも1生成とする参考値） | 日本語の歌と歌詞、最大3分の案内あり。90秒ちょうどになるかは未確認 | APIページは商用表示。動的料金を読めず、公式の古い記事だけで値を確定しない。所要時間未測定 | 2026-11-15：[API・言語](https://fal.ai/models/fal-ai/lyria3/pro/api)、[参考の公式記事](https://fal.ai/learn/tools/best-text-to-music-apis-2026) |
| 高品質・主：Eleven Music（fal経由） | **1.20 / 1.80 USD＝180 / 270円**。0.60 USD/出力分、分に切り上げ。90秒は2分課金 | composition planで歌詞・区間の時間を指定。開発元が日本語を明記 | falに商用表示。ゲームなどへの利用を案内。ただし配布形態と音楽向けの条件は有効化前に照合。所要時間未測定 | 2026-11-15：[fal現行料金](https://fal.ai/models/fal-ai/elevenlabs/music)、[開発元の用途・言語](https://elevenlabs.io/docs/overview/capabilities/music) |
| 高品質・控え：MiniMax Music 2.6 | **現行料金未確認**。fal公式記事では0.15 USD/生成＝22.50円（どちらの長さも1生成とする参考値） | 歌詞と構造タグあり。**日本語対応の公式な列挙は今回確認できず、試聴も未実行** | 商用表示あり。開発元の最初の音20秒未満は宣伝値で、falの完了時間ではない。価格と日本語を確かめるまで無効 | 2026-11-15：[API](https://fal.ai/models/fal-ai/minimax-music/v2.6/api)、[開発元](https://www.minimax.io/news/music-26)、[参考記事](https://fal.ai/learn/tools/best-text-to-music-apis-2026) |

**既存の「高品質の歌60E」は、今回選んだEleven Musicの原価を支えません。** 90秒なら少なくとも450E、3分なら675Eが、為替150円・原価2.5倍の式による値です。控えに選んだMiniMaxの単価と日本語を確かめ、60Eで出すのか、Eleven向けに値段を分けるのかを実装時に決めます。ここではコンテンツの値段を勝手に書き換えません。

ElevenLabs直契約の公開API料金には Music 0.15 USD/分という別の表示があります。[公式価格](https://elevenlabs.io/pricing/api)（2026-11-15）。falの単価や切り上げと混ぜません。必要なプラン・API権限・課金単位を直契約で確認するまでは、安いほうを選んで原価に使いません。Sunoの正規の汎用APIは今回の公式情報で確認できず、採用しません。

## 6. 声：日本語の候補3つ

| 候補 | 日本語100字の価格 | 最初の音・気持ち | 声の数・商用 | 確認日・公式の出どころ |
|---|---|---|---|---|
| **Fish paid s2.1-pro（主）** | 15 USD / 100万**UTF-8バイト**。100字＝300bytesなら **0.0045 USD＝0.675円**。記号や絵文字は実バイト数で数える | ストリーミング、自然言語の表現指定。200ms未満という開発元の案内はあるが、日本からの実測・保証ではない | ライブラリは200万超のコミュニティ声との案内。日本語で商用権を確認できた声の数は**未確認**。有料APIと権利を確認した声だけを使う。自前重みの研究用条件とは別 | 2026-11-15：[単価](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits)、[API](https://fish.audio/developers/)、[声と権利](https://fish.audio/voice-library/) |
| **Eleven v4 Turbo（控え）** | 0.04 USD / 1000字＝ **0.004 USD＝0.60円** | 音声タグ、低遅延用。約100msは開発元の目安。日本語の発音・感情とp95は未測定 | 90超の言語の案内。使える声はライブラリ・権利・プランで変わり、日本語の利用可能数は未確認。有料商用条件で使う | 2026-11-15：[API価格](https://elevenlabs.io/pricing/api)、[モデル](https://elevenlabs.io/docs/overview/intro)、[商用条件の案内](https://elevenlabs.io/text-to-speech) |
| Gemini 3.8 Flash-Lite TTS paid（比較） | 現在は入力0.50 / 音声出力6 USD/100万tokens。100入力tokens＋10秒（250audio tokens）の**仮定なら0.00155 USD＝0.2325円**。文字単価ではない | style・accent・pace・toneの指定。日本語対応。TTFAは未確認 | 既定30声のほか拡張の仕組みあり。無料枠は改善に使われる、有料枠は使われないとの表記。商用利用・配布はAPI規約を適用 | 2026-11-15：[生成・声・言語](https://aistudio.google.com/docs/speech-generation)、[価格](https://aistudio.google.com/docs/pricing)、[規約](https://ai.google.dev/gemini-api/terms) |

Geminiの上の割引は2026-12-31まで。2027-01-01から入力1 / 音声12 USDとなる予定が価格ページにあるため、恒久の単価にしません。モデルごとの声の権利や声のIDは確認してから入れます。

Fishの50字の台詞は上の仮定で0.3375円、2.5倍なら0.84375Eです。既存の0.5E/行はこの長さの採用単価では粗利60%に届かないため、候補値は **50字まで0.9E/行** にします。台本の事前録音は1回の制作費として別に記録します。

**試聴は未確認（理由：本物のAPI呼び出しと支出の了承・鍵を使っていない）**。直・澄香の同じ台詞を各3種類の気持ちで録り、発音、声の安定、気持ち、TTFAと完了時間を比べるのが次の接続試験です。声を複製する機能は入れません。

## 7. 検査

> 2026-12-08の方針（[01](01-product.md)の0の5）で、Aurora は内容の審査を使わない。この節は調査の記録。

| 候補 | 無料で使える範囲 | 日本語・画像 | 判断と未確認 | 確認日・公式の出どころ |
|---|---|---|---|---|
| **OpenAI omni-moderation-latest（主）** | Moderation endpointは無料。無料が無制限の呼び出し数を意味しない。アカウントのrate limitは未確認 | テキストと画像、音声は対象外。日本語の業務データでの精度は未検証 | 入出力の安全検査に使う。実在人物・既存作品との類似、声の権利、親密の会話の製品ルールを全部判定するものではない | 2026-11-15：[公式文書](https://developers.openai.com/api/docs/guides/moderation) |
| **Azure AI Content Safety（控え）** | 無料Web枠は月5000テキストレコード＋5000画像。上限で停止。Standardの金額は地域を選ぶ動的表示のため未確認 | Text / Image APIあり。画像は4MBまで。日本語の精度・適用言語の現行一覧は未確認 | 無料枠を超える際に自動で有料へ移さない。Azureリソースと地域は未作成。公開前の失敗は保留 | 2026-11-15：[料金](https://azure.microsoft.com/en-us/pricing/details/content-safety/)、[概要](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/overview)、[制限](https://learn.microsoft.com/en-us/azure/ai-services/content-safety/region-availability) |

標準の頭脳による状況分類・危機対応の判定は別途のトークン原価に含めます。APIの障害や未判定を「安全」として通しません。

## 8. Stripe：既存の口座に足す手順

**口座の現在の状態は未確認**。この作業ではDashboardへログインせず、商品・鍵・ドメインを変更していません。同じ事業者・同じ口座に足せるかは、事業内容・既存の設定・審査状態をオーナーが確認する必要があります。

| 手順 | 確認内容 | 確認日・公式の出どころ |
|---|---|---|
| 1. 口座と事業内容 | 対象の口座を選び、事業内容、サイトURL、連絡先、必要な追加審査を確認。別サービスの既存商品や口座共通の表示設定を上書きしない | 2026-11-15：[日本の開始手順](https://support.stripe.com/questions/getting-started-with-stripe-a-guide-for-users-in-japan) |
| 2. テストで商品と価格 | Product catalog → Add product。Aurora用と分かる商品名。JPY、税込、月額3種、買い足しと直接購入の一回払い。ProductとPriceのIDを別に控える | 2026-11-15：[商品・価格](https://docs.stripe.com/products-prices/manage-prices) |
| 3. 申込確認とWebhook | 最終画面で金額・頻度・総額・提供時期・解約方法・返金条件を示す。Aurora専用の処理と冪等キーを用意。試験後、本番へのコピーは別途具体的に了承を得る | 2026-11-15：[表示のガイド](https://support.stripe.com/questions/jp-specified-commercial-transactions-act)、[商品と本番コピー](https://docs.stripe.com/products-prices/manage-prices) |
| 4. ドメイン | Elementsや埋め込みCheckoutのLink/Apple Pay/Google Payを使うドメインを登録する。StripeホストのCheckoutや有料の独自Checkoutドメインとは別。テスト・本番で状態を確認 | 2026-11-15：[ドメイン登録](https://docs.stripe.com/payments/payment-methods/pmd-registration) |
| 5. 審査に出す表示 | 特商法の表記（運営者、住所、電話・メール、価格と追加費用、支払、提供、返品・解約、動作環境等）、利用規約、プライバシー、返金方針、商品と価格、購入導線をサイトから確認できるようにする | 2026-11-15：[Stripeが求める開示](https://support.stripe.com/questions/how-to-create-and-display-a-commerce-disclosure-page?locale=ja-JP) |

ここで確認したのはStripeの手順と求める表示です。Auroraのエネルギーの法的区分や、全ての法律に適合するという判断ではありません。既存の「公開前に専門家が確認する」計画はそのままです。

## 9. ホーム画面のページへの通知

| 端末 | 現在の条件・実装方針 | 未確認 | 確認日・公式の出どころ |
|---|---|---|---|
| iPhone / iPad | iOS/iPadOS 16.4以降のホーム画面Webアプリ、利用者の操作から通知許可。manifestでWebアプリとして開く。通常のWeb PushはPush/Notifications/Service Workerを使う。18.4以降にはDeclarative Web Pushもある | 対象の実機OS、権限、集中モード、配送とタップ遷移は未試験 | 2026-11-15：[基本条件](https://webkit.org/blog/13878/)、[18.4以降の方式](https://webkit.org/blog/16535/meet-declarative-web-push/) |
| Android / Chrome | HTTPS・対応ブラウザ・Service Worker・Push購読・利用者の許可を基本とする。ホーム画面への追加そのものを全Androidの必須条件にしない。受信したPushは利用者に通知として表示 | 実機Chrome/OS、通知権限、電池制限、購読の失効、到達時間は未試験。対応APIを実行時に確認 | 2026-11-15：[通知の仕組み](https://web.dev/articles/push-notifications-overview)、[Pushの導入](https://web.dev/articles/push-notifications-subscribing-a-user) |

採用はWeb Push、控えはアプリ内の報告。メールの接続先は別途の通知実装票で選びます。この調査でメール送信や通知配信はしていません。

## 10. 契約枠の持ち込み

| 会社 | 確認結果 | Auroraでの扱い | 確認日・公式の出どころ |
|---|---|---|---|
| **OpenAI** | Sign in with ChatGPTがある。有料・遠隔ホストのアプリは商業パートナー向けの申請対象。OSS/ローカル向けの公開登録経路とは条件が違う | [申請フォーム](https://openai.com/form/sign-in-with-chatgpt-interest/)をオーナーが提出。アプリ・用途・コールバック等を準備する。**Auroraの採択・利用権は未確認**。既存Codexの認証を転用しない | 2026-11-15：[client IDの申請](https://developers.openai.com/siwc/request-client-id)、[有料/遠隔アプリの扱い](https://developers.openai.com/siwc/token-sharing-open-source) |
| Anthropic | Claudeアカウントの認証を自作アプリへ載せたり、利用者のFree/Pro/Max等の資格情報で代理送信することを認めない旨の規定あり。正規Claude Codeを製品内で使う場合は別の条件 | Auroraの会話APIへの契約枠転用は採らない。APIまたは正規の提携がある場合だけ | 2026-11-15：[認証と製品への搭載条件](https://code.claude.com/docs/en/legal-and-compliance) |
| Google | Gemini APIのOAuthはCloudプロジェクト/APIの認証。Google AI Pro/Ultraの消費者向け枠をAuroraで使う正式制度は、今回の公式文書で確認できず | **未確認（制度・申請先を確認できず）**。APIキー経路を候補にする | 2026-11-15：[OAuth](https://ai.google.dev/gemini-api/docs/oauth)、[API課金](https://ai.google.dev/gemini-api/docs/billing) |
| Meta・xAI・Qwen・GLM・DeepSeek | OpenRouterにモデルはあるが、それは消費者の月額枠を持ち込める証拠ではない。各社の同等の公開制度を確認できず | **未確認（公式な持ち込み制度と申請先が見つからず）**。API利用と分ける | 2026-11-15：[対象モデルの公式一覧](https://openrouter.ai/api/v1/models)、[APIの集約という位置づけ](https://openrouter.ai/terms) |

どの会社も、APIキーの持ち込みと消費者向けの契約枠の持ち込みを同じものとして説明しません。

## 11. 最初の5分の原価

仮定を固定して積算します。**実測した原価ではありません**。1USD＝150円、標準の頭脳は割引を使わず0.20/0.60、台詞の声はFish paid。キャッシュによる割引なし。20,000入力tokens＋8,000出力tokensを、会話・演出・短い作品・検査用分類の合計枠として置きます。思考tokensも出力に入れ、枠を超える作品はこの見積もりで呼びません。

| 原価 | 支える：45秒の歌 | 率いる：診断 | 確認日・公式の出どころ |
|---|---:|---:|---|
| 文章合計：20k入力・8k出力 | 0.0088 USD＝1.32円 | 0.0088 USD＝1.32円 | 2026-11-15：[DeepInfra価格](https://deepinfra.com/pricing) |
| 声：任意の5行×50字、全字3bytesの仮定 | 0.01125 USD＝1.6875円 | 同じ | 2026-11-15：[Fish単位と価格](https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits) |
| 作品の絵1枚：1024×768、切り上げ1MP | 0.003 USD＝0.45円 | 0.003 USD＝0.45円（実際には不要なら呼ばない） | 2026-11-15：[schnell価格](https://fal.ai/models/fal-ai/flux/schnell) |
| 歌45秒 | 0.009 USD＝1.35円 | なし | 2026-11-15：[ACE-Step](https://fal.ai/models/fal-ai/ace-step) |
| Moderation API | 0円 | 0円 | 2026-11-15：[OpenAI文書](https://developers.openai.com/api/docs/guides/moderation) |
| **合計** | **4.8075円** | **3.4575円** | 上の確認済み単価の算術 |
| **再生成等の余裕20%** | **5.769円** | **4.149円** | 計画上の仮定 |
| 為替200円、余裕20%の感度確認 | **7.692円** | **5.532円** | 実勢為替ではなく、変動に備える計算 |

この枠なら両方とも20円以内です。初回に高品質の歌を選んだ場合、文章が長くなった場合、何度も作り直した場合まで20円以内という結果ではありません。高品質の自動切り替えはしません。控えFireworksの0.30/1.20で全文を作った場合も、為替150円・20%余裕で支える6.993円、率いる5.373円となります。

台本音声・立ち絵の事前制作、ストレージ・配信・VPS・税・口座の前払いは訪問ごとの上表に含みません。実装後は実際のusageと請求で再計算します。

## 12. 残っていた確認項目の結論

| 元の項目 | 状態・理由 | 確認日・公式の出どころ |
|---|---|---|
| 標準の頭脳の価格・速さ・データ・組み込み | **価格・データは確認済み、選定済み**。速度と口座ごとの条件は未確認。主DeepInfra。2026-12-07からモデルはGLM-5.3-Flash、同じ提供元の控えはDeepSeek-V4.1-Flash、提供元の控えはFireworks。本文2の通り | 2026-11-15：[主の価格](https://deepinfra.com/pricing)、[控えのモデル](https://fireworks.ai/models/deepseek-ai/deepseek-v4p1-flash) |
| OpenRouterの手数料と利用条件 | **確認済み**。5.5%と8%を区別。全モデルの条件と提供元ごとの価格は有効化前に再照合 | 2026-11-15：[価格](https://openrouter.ai/pricing)、[規約](https://openrouter.ai/terms) |
| 標準と高品質の絵 | **候補と主の価格は確認済み**。控えLightningの価格、透過、人物保持の実測は未確認 | 2026-11-15：[schnell](https://fal.ai/models/fal-ai/flux/schnell)、[Kontext](https://fal.ai/models/fal-ai/flux-pro/kontext) |
| 日本語の歌・商用・費用 | **主候補の単位・価格・条件は確認済み**。試聴、Lyria/MiniMaxの動的料金、MiniMaxの日本語は未確認 | 2026-11-15：[ACE](https://fal.ai/models/fal-ai/ace-step/api)、[Eleven](https://fal.ai/models/fal-ai/elevenlabs/music) |
| 声の聞き比べと商用条件 | **候補と単価を確認済み**。声ごとの権利、同じ台詞での試聴・TTFAは未確認。鍵と実呼び出しを使っていないため | 2026-11-15：[Fish](https://fish.audio/developers/)、[Eleven](https://elevenlabs.io/pricing/api)、[Gemini](https://aistudio.google.com/docs/speech-generation) |
| 無料の検査API | **確認済み**。口座のrate limitと日本語精度は未確認 | 2026-11-15：[OpenAI](https://developers.openai.com/api/docs/guides/moderation)、[Azure](https://azure.microsoft.com/en-us/pricing/details/content-safety/) |
| Stripe商品・表示 | **一般手順は確認済み**。現在の口座に足せるかは未確認（口座にアクセスしていない） | 2026-11-15：[商品](https://docs.stripe.com/products-prices/manage-prices)、[開示](https://support.stripe.com/questions/how-to-create-and-display-a-commerce-disclosure-page?locale=ja-JP) |
| iPhone/Android通知 | **仕様条件は確認済み**。実機試験は未確認 | 2026-11-15：[WebKit](https://webkit.org/blog/13878/)、[web.dev](https://web.dev/articles/push-notifications-overview) |
| 入れた技術の版 | **この票の対象外**。未導入の版を確定しない。T-001の docs/setup/versions.md に実導入時の版を記録 | 2026-11-15：[版を固定する考え方](https://nodejs.org/en/about/previous-releases)。担当は tasks/T-001 |
| 契約枠の持ち込み | **OpenAIの正式な申請先・条件を確認済み**。採択は未確認。各社の結論は本文10 | 2026-11-15：[OpenAI申請案内](https://developers.openai.com/siwc/request-client-id)、[Anthropic](https://code.claude.com/docs/en/legal-and-compliance) |
| 立ち絵の重みと拡張のライセンス | **T-022で確認する**。この票では再調査やモデルの導入をしない | 2026-11-15：[BFLの候補モデル](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)。担当は tasks/T-022 |

未確認の列には理由と次に確認する対象を残しました。確認表としての調査完了と、接続・試聴・本番審査の完了を区別します。
