# 提供元の部品

`createTextPorts` で標準の OpenAI 互換の接続先と、上位の OpenRouter を組む。上位のモデルIDは `Agency.route.model` を使い、経路の事業者とそこで使う単価を設定する。
`content/prices.json` にある OpenRouter の参考値は候補の比較用。実際の経路を確認するまではその値で呼ばない。単価の入力・出力・キャッシュ欄は、各100万トークンあたりのマイクロ米ドル。
`createDiskStorage` は指定ディレクトリにファイルを保存し、SHA-256 と媒体のURLを返す。URLを配信する経路と閲覧権限は、呼び出す側で組む。

`corepack pnpm --filter @aurora/server run live:text` は標準の接続を1回試し、原価・所要時間を出す。必要な環境変数は `TEXT_HOUSE_BASE_URL`、`TEXT_HOUSE_API_KEY`、`TEXT_HOUSE_MODEL`。オーナーが実接続を了承した場合に実行する。

`createHousePorts` は DeepInfra の文章と審査の接続口を作る。標準・控え・審査のモデルは、価格表に有効な単価が要る。審査は `deepinfra`（作品審査だけ）か `openai`（OpenAI の一般審査を先に通す）。`withFallback` は、標準のモデルが処理の前に断ったとき（`ProviderRejected`。429・503ほか）だけ、控えのモデルに別の冪等キーで1回送り直す。応答が届き始めたあとや、結果が分からない失敗では切り替えない。

作品審査（`createModerationPort`）の応答は `allowed`・`reasons`・`crisis` だけのJSON。許可なら理由は空で危機ではなく、不許可なら理由があり危機かどうかを必ず書く。許可の応答で `crisis` だけが抜けた（または `null`）ときは危機なしと読む。不許可で抜けたとき、真偽でない値、余分な項目は、読めない応答として止める（T-090）。

`createModerationPort` は設定済みの文章モデルを Aurora の検査口につなぐ。18歳未満として描かれる人物は、場面にかかわらず `minor` で拒否するよう指示する。さらに `minor-age.ts` の規則で、はっきり書かれた未成年（「十七歳」「17才」「高校二年」「未成年」など）を見つけたら、AI が許可しても拒否して `minor` を足す（T-085）。危機の判定は AI のものを残す。数字で書いた18歳未満の年齢は、人以外（「五歳の猫」）でも止める厳しめの規則。

会話の検査（`ModerationRequest.conversation`、T-091）は、港の社員との相談の返事を作る呼び出しの、入力と出力の審査だけで使う。利用者が自分の子どもや家族・知人（18歳未満を含む）の話をすることを受け、18歳未満を性的に扱う内容や危害をあおる内容は `minor` で止めるよう指示する。本人や家族・知人の話は `real_person`・`personal_data` にしない。はっきり書かれた未成年の規則（`minor-age.ts`）は使わない。作品の検査（省略時）は変えない（2026-12-08のオーナー決定：相談の話題としては受けるが、作品には18歳未満の人物を描かない）。画像を検査するときは画像入力に対応するモデルが必要。通常起動では物語制作を明示的に有効にした構成で使う。採用前に、実際の入力で判定精度、指示を含む資料への耐性、価格と処理地域を確かめる。

`evaluateModeration(port)` に検査口を渡すと、日本語の合成23件を順に評価する。結果はケースID、誤許可・誤拒否・危機・理由・判定不能の差分、取得できた原価。判定不能の行には理由の種類 `failure` を付ける。`refused`（提供元が処理の前に断った）、`malformed`（AI は応答したが決まった形でない）、`timeout`（1件30秒を過ぎた）、`unknown`（それ以外。接続口が中身を伏せる）。例外の文言や応答の本文は残さない（T-086）。試験では偽の検査口を使う。実サービスを渡す評価は別途了承が必要で、結果は画像の精度や本番全体の合格を示さない。

オーナーが実接続を了承した場合は、`TEXT_HOUSE_API_KEY` と審査のモデル（`STORY_MODERATION_MODEL`、なければ `TEXT_HOUSE_MODEL`）を設定して `corepack pnpm --filter @aurora/server run live:moderation --run` を実行する。`STORY_SAFETY=deepinfra` なら、合成文23件をDeepInfraの作品審査だけへ送る（OpenAIは呼ばない）。省略時と `openai` は `OPENAI_API_KEY` も要り、23件をOpenAIの一般安全審査へ送り、許可された文をDeepInfraの作品審査へ送る。判定差分または判定不能が1件でもあれば終了コード1を返す。通常起動やgateからは実行しない。

`createSafetyModerationPort` はOpenAIの一般安全審査を既存の検査口に変換する部品。作品固有の判定と組み合わせて使う。通常起動で物語制作を有効にするときと接続評価で使う。[審査のAPI仕様](https://developers.openai.com/api/docs/guides/moderation)
