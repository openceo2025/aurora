# 提供元の部品

`createTextPorts` で標準の OpenAI 互換の接続先と、上位の OpenRouter を組む。上位のモデルIDは `Agency.route.model` を使い、経路の事業者とそこで使う単価を設定する。
`content/prices.json` にある OpenRouter の参考値は候補の比較用。実際の経路を確認するまではその値で呼ばない。単価の入力・出力・キャッシュ欄は、各100万トークンあたりのマイクロ米ドル。
`createDiskStorage` は指定ディレクトリにファイルを保存し、SHA-256 と媒体のURLを返す。URLを配信する経路と閲覧権限は、呼び出す側で組む。

`corepack pnpm --filter @aurora/server run live:text` は標準の接続を1回試し、原価・所要時間を出す。必要な環境変数は `TEXT_HOUSE_BASE_URL`、`TEXT_HOUSE_API_KEY`、`TEXT_HOUSE_MODEL`。オーナーが実接続を了承した場合に実行する。

`createHousePorts` は DeepInfra の文章の接続口を作る。標準と控えのモデルは、価格表に有効な単価が要る。`withFallback` は、標準のモデルが処理の前に断ったとき（`ProviderRejected`。429・503ほか）だけ、控えのモデルに別の冪等キーで1回送り直す。応答が届き始めたあとや、結果が分からない失敗では切り替えない。

文章の接続口は、道具を渡されると、OpenAI 互換の `tools`（`type: function`）と `tool_choice: auto` を送る（T-096）。
- 指示は、DeepInfra の案内（T-083）に合わせて、システムの発言にせず、最初の利用者の発言の頭に置く。道具がなければ、今までどおりシステムの発言で送る。
- 道具を呼んだ返事は `tool_calls`（本文が空なら `content: null`）、道具の返事は `role: "tool"` と `tool_call_id` で送る。
- 流れてくる `tool_calls` の断片は、番号（`index`）ごとにつなぐ。呼び出しの番号と名前は最初の断片で受け取り、引数をつなぐ。番号がなければ `call_<index>` を付ける。名前がなければ、結果が分からない失敗（`bad_tool_call`）にする。
- 終わりの理由 `tool_calls` は、道具を渡したときだけ受け付ける。道具を渡していない依頼に道具の呼び出しが来たら、`unexpected_tool_call`。
- 控え（`withFallback`）は、道具を渡した依頼も、そのまま控えのモデルに送り、呼んだ道具をそのまま返す。

内容の線引きは、モデル自身の安全の仕組みに任せる。Aurora は検査の部品を持たない（[01](../../../../docs/01-product.md)の0の5）。作品審査（`moderation.ts`）、OpenAI の一般審査（`safety-moderation.ts`）、はっきり書かれた未成年の規則（`minor-age.ts`）、審査の評価（`moderation-eval.ts` と `live:moderation`）は、T-095 で外した。

`failureOf`（`failure.ts`）は、呼び出しの失敗を4つの種類に分ける。`timeout`（中断の合図が来た）、`refused`（提供元が処理の前に断った）、`malformed`（応答が JSON として読めないか、決まった形でない）、`unknown`（それ以外。接続口が中身を伏せる）。`live:harbour` と `live:consult` の `failures` で使う。例外の文言や応答の本文は残さない。
