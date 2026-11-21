# 提供元の部品

`createTextPorts` で標準の OpenAI 互換の接続先と、上位の OpenRouter を組む。上位のモデルIDは `Agency.route.model` を使い、経路の事業者とそこで使う単価を設定する。
`content/prices.json` にある OpenRouter の参考値は候補の比較用。実際の経路を確認するまではその値で呼ばない。単価の入力・出力・キャッシュ欄は、各100万トークンあたりのマイクロ米ドル。
`createDiskStorage` は指定ディレクトリにファイルを保存し、SHA-256 と媒体のURLを返す。URLを配信する経路と閲覧権限は、呼び出す側で組む。

`corepack pnpm --filter @aurora/server run live:text` は標準の接続を1回試し、原価・所要時間を出す。必要な環境変数は `TEXT_HOUSE_BASE_URL`、`TEXT_HOUSE_API_KEY`、`TEXT_HOUSE_MODEL`。オーナーが実接続を了承した場合に実行する。

`createModerationPort` は設定済みの文章モデルを Aurora の検査口につなぐ。画像を検査するときは画像入力に対応するモデルが必要。通常起動では物語制作を明示的に有効にした構成で使う。採用前に、実際の入力で判定精度、指示を含む資料への耐性、価格と処理地域を確かめる。

`evaluateModeration(port)` に検査口を渡すと、日本語の合成20件を順に評価する。結果はケースID、誤許可・誤拒否・危機・理由・判定不能の差分、取得できた原価。試験では偽の検査口を使う。実サービスを渡す評価は別途了承が必要で、結果は画像の精度や本番全体の合格を示さない。

オーナーが実接続を了承した場合は、`OPENAI_API_KEY`、`TEXT_HOUSE_API_KEY`、`STORY_MODERATION_MODEL` を設定して `corepack pnpm --filter @aurora/server run live:moderation --run` を実行する。1回で合成文20件をOpenAIの一般安全審査へ送り、許可された文をDeepInfraの作品審査へ送る。判定差分または判定不能が1件でもあれば終了コード1を返す。通常起動やgateからは実行しない。

`createSafetyModerationPort` はOpenAIの一般安全審査を既存の検査口に変換する部品。作品固有の判定と組み合わせて使う。通常起動で物語制作を有効にするときと接続評価で使う。[審査のAPI仕様](https://developers.openai.com/api/docs/guides/moderation)
