# 07 構成

## 1. 全体

```text
スマホのブラウザ（ホーム画面に追加できるページ）
   │  命令（POST）／ 出来事の流れ（SSE）／ 画面の元データ（GET）
   ▼
apps/server（Node 1プロセス）───── PostgreSQL
   │   ├ 認証・利用者・同意
   │   ├ 台帳（エネルギー、コイン）
   │   ├ 演出（つくり手のふるまい）
   │   ├ 作品づくり（品目の段取り、待ち行列）
   │   ├ 街（売れ行きの予定、順位、広場）
   │   └ 生成の関門 ──► 外部サービス（文章、絵、音、声、映像、検査）
   ▼
作品の置き場（ファイル）──► 別ドメインから配信（利用者のページ）
```

- 置き場所：今のConoHa VPS。Mind Atlas とは別のプロセス、別のデータベース、別の systemd、別の nginx 設定。
- 自宅のPCは、提供の経路に入れない。生成はすべて外部サービスのAPIで行う。
- 長い処理はHTTPの中で待たない。待ち行列に積み、出来事で知らせる。

## 2. 置き場（リポジトリ）

| 場所 | 中身 | 決まり |
|---|---|---|
| `packages/contracts` | 命令、出来事、画面の元データ、品目・人物・街のデータの型（zod） | 変えるには変更願いが要る（[AGENTS.md](../AGENTS.md)） |
| `packages/core` | 台帳の計算、値付け、売れ行き、開く条件、絆、演出の選び方 | 純粋な関数だけ。通信・時計・乱数・ファイルに触れない |
| `apps/server` | HTTP、認証、データベース、待ち行列、生成の関門、外部サービスの接続、通知、決済 | 外部サービスは接続口（port）の向こう側だけ |
| `apps/web` | 画面。扉、ADVの舞台、箱庭、街、作品の表示、店、設定 | 業務の判断を持たない。出来事を映すだけ |
| `content/` | 人物、台本、品目、街、住民、家具、値段 | データだけ。`content/fronts/oshi` と `content/fronts/ceo` に入口ごとの台本 |
| `assets/` | 絵と音（配信用に軽くしたもの） | 元データはリポジトリの外 |
| `tools/` | 検査、作業フォルダ、タスク一覧、絵の加工 | |
| `docs/`、`tasks/` | 設計とタスク票 | |

依存の向き：`web → contracts`、`server → core → contracts`、`core` は何にも依存しない（contracts を除く）。

## 3. 使う技術

確かな版は、T-001 で入れた時点のものを `docs/setup/versions.md` に確認日つきで書く。

| 役割 | 選択 | 理由 |
|---|---|---|
| 言語 | TypeScript（strict） | 全モデルが最も確実に書ける |
| サーバー | Node 24、Fastify | VPSに既にある構成と同じ系統。軽い |
| データベース | PostgreSQL（素のSQLの移行ファイル） | 既にVPSで動いている |
| 待ち行列 | PostgreSQL の表（`FOR UPDATE SKIP LOCKED`） | 4GBのVPSに別の常駐物を増やさない |
| 画面 | React、Vite、ホーム画面に追加できる構成（PWA） | 全モデルが最も確実に書ける |
| 箱庭の描画 | PixiJS | 大勢を毎秒60コマで動かす |
| ADVの舞台 | DOMとCSS（必要なところだけcanvas） | 文字と絵の重ね合わせが主。軽い |
| 型と検査 | zod | 境界の入力を実行時に検査する |
| 試験 | Vitest、画面は Playwright | 通常の試験はオフライン |

## 4. 画面とサーバーの会話

| 経路 | 用途 |
|---|---|
| `GET /api/view` | いまの世界の写し（[world.ts](../packages/contracts/src/world.ts)）。開いたときに1回 |
| `GET /api/stream?after=<seq>` | 出来事の流れ（SSE）。切れたら続きから |
| `POST /api/command` | 命令1つ（[commands.ts](../packages/contracts/src/commands.ts)）。冪等キーつき |
| `GET /media/...` | 絵と音 |
| `https://<作品用ドメイン>/w/<id>/` | 公開ページ |

- 出来事には、通し番号、版、時刻がある。同じ出来事が2回届いても、画面は1回だけ反映する。知らない種類の出来事は、無視して進む。
- 命令を1つ足すときは、型に1つ足し、処理のファイルを1つ足す。ほかの命令に触れない。

## 5. データ（主な表）

| 表 | 中身 |
|---|---|
| users, sessions, consents, invites | 利用者、ログイン、同意、招待 |
| homes | 入口ごとの拠点（1人が2つまで） |
| agents | 利用者ごとのつくり手・秘書・社員（人物の定義は content、状態はここ） |
| memories | 出来事の記録（追記）と、要約、利用者について覚えた事実 |
| projects, project_steps | 進行中の仕事と段 |
| works, artifacts | 作品と、その部品（ファイルの場所、内容の指紋） |
| questions | 分かれ道の質問と答え |
| releases, market_events | 発表と、予定された反応 |
| energy_ledger, coin_ledger | 台帳（追記だけ） |
| unlocks | 持っている力、資源、家具、衣装 |
| events | 利用者ごとの出来事の流れ（通し番号つき） |
| jobs | 待ち行列 |
| purchases, stripe_events | 購入と、決済からの通知 |
| reports, moderation | 通報と検査の結果 |

- 状態の更新と出来事の追加は、同じトランザクションで行う。

## 6. 生成の関門

外部のAIを呼ぶ道は、ここ一本にする。

```text
要求 → 上限の確認 → 入力の検査 → エネルギーの予約 → 外部サービス → 出力の検査
     → 保存 → 実費で確定（失敗なら取消） → 出来事を出す
```

接続口（[ports.ts](../packages/contracts/src/ports.ts)）は6つ。文章、絵、音、声、映像、検査。提供元ごとの部品を差し替える。

| 接続口 | 最初に使うもの | 補足 |
|---|---|---|
| 文章（標準） | DeepSeek の公開モデルを、米国の事業者が動かしているもの | OpenAI互換の窓口。接続先は設定で替える。画面に名前を出さない |
| 文章（上位） | OpenRouter 経由で各社 | 1つの鍵で、OpenAI、Anthropic、Google、Meta、xAI、Qwen、GLM ほか。提供元を足すのはデータの追加だけ |
| 絵 | fal.ai 経由 | 標準（安い・速い）と高品質（人物を保てる）の2段 |
| 音 | fal.ai または専業のAPI | 標準と高品質の2段 |
| 声 | Fish Audio のAPI（候補） | 試聴して決める |
| 映像 | サーバーで絵と音を束ねる（ffmpeg、同時に1本） | 動画の生成は上位として後から足す |
| 検査 | 標準の頭脳による分類＋提供元の検査API | |

- 提供元を1社足すのは、部品1つと設定1行。オーナーが増やしていく前提の形にする。
- 契約枠の持ち込み：公式の仕組みがあるのは OpenAI だけ（申請制）。Anthropic は、契約枠を他社のアプリで使うことを禁じている。通ったら「文章」の接続口に1つ足す。APIキーの持ち込みは、全社について同じ口で受けられる。
- 通常の試験は、偽の部品で動かす。本物を呼ぶのは `live:*` の操作だけで、オーナーの了承が要る。

## 7. つくり手のふるまい（演出）

```text
状況（いま何が起きたか） → 場面を選ぶ（core） → 指示を組む（人物＋関係＋記憶＋状況＋場面）
   → 文章の接続口（流しながら返す） → 台詞・表情・覚えること・次の動きに分ける → 出来事
```

- **場面（beat）**は `content/fronts/*/beats` に置く。きっかけ、頻度の上限、AIモデルへの指示、台本つきの台詞を持つ。入口の作り分けは、ここで行う。
- 記憶は3層。直近のやりとり、要約、利用者について覚えた事実。要約は裏で作り直す。
- 分かれ道の質問は、1作品に1回まで。期限が来たら、つくり手が自分で選ぶ。

## 8. 作品づくり（段取り）

- 品目（[05](05-catalogue.md)）はデータ。段の並び、使う力、質問の位置、見せ方を持つ。
- 段は冪等。同じ段を2回動かしても、作品は1つ、支払いは1回。
- 途中で落ちたら、続きから再開する。3回失敗したら止め、エネルギーを戻し、つくり手が詫びて代案を出す。

## 9. 安全

- 利用者のページは別ドメインから配る。外部通信を禁じ、本体の中では隔離した枠に入れる。
- 他人の作品や感想をAIに読ませるときは、指示ではなく資料として渡す。
- 入力の長さ、回数、同時実行に上限。
- 記録に、会話の全文・鍵・個人を特定する情報を出さない。
- 夜ごとにデータベースと作品の置き場を、VPSの外へ写す。

## 10. 配置

- `aurora.service`（systemd、メモリ上限つき）。nginx に本体用と作品用の2つのホスト。
- 配置は、押し出し済みのコミットから手順書どおりに行う。毎回、オーナーの了承を取る。
- 作品の置き場は、はじめはVPSのディスク。置き場の出し入れは一か所にまとめ、利用者が100人に近づいたら外部の保管サービスへ替える。

## 11. 通知

- ホーム画面に追加した人へは、ブラウザの通知。
- iPhoneは、ホーム画面に追加した場合だけ届く。届かない人にはメール。
- 1日の通知は2通まで（朝の報告と、完成・質問のどちらか）。夜は送らない。

## 12. 人物と絵のデータ

（2026-11-12 に決めた形。共通の型は、T-021 で、この形に直した。型は `packages/contracts/src/` の `parts.ts`、`sprites.ts`、`behaviour.ts` にある。）

利用者のつくり手は、部品の組み合わせで決まる。

| 部品 | 数 | 置き場 | 主な項目 |
|---|---|---|---|
| 見た目（Look） | 100＋持ち込み | `content/looks/*.json`、絵は `assets/looks/<番号>/` | 性別、絵柄と味、主の色、持っている絵の一覧、おすすめの組み合わせ（性格、声、得意分野、名前の候補3つ） |
| 性格の型（Personality） | 推し8、秘書4、社員6 | `content/personalities/*.json` | 役、口調、芯、弱み、好き嫌い、一人称（男女）、呼び方の提案、やらないこと |
| 声（Voice） | 15前後 | `content/voices.json` | 提供元での番号、性別、説明 |
| 関係（Relation） | 3 | `content/relations.json` | 名前、AIモデルへの指示 |
| 絵の目録（Sprite） | 150 | `content/sprites.json` | 番号、組、感情、強さ1〜3、しぐさ、服、絆の下限、状況、説明、描くときの指示文 |

- 利用者ごとのつくり手は、見た目・性格・声・関係・名前・得意分野を持つ。
- 公式の人物（直など）は、決まった組み合わせに名前を付けたもの。
- 持ち込みの人物は、利用者ごとの見た目（絵の一覧つき）と、自分で書いた口調。`content` ではなく、データベースと置き場に持つ。本人にだけ見える。

### 絵の選び方

1. AIモデルは、台詞と一緒に「感情」と「強さ」（必要なら「しぐさ」）を返す。150の番号は見せない。
2. サーバーが、その人物が持っている絵から1枚を選ぶ。感情と強さが合う、いまの服、絆の下限を満たす、状況が合う、の順で絞る。
3. 親密の絵は、絆と状況がそろったときだけ候補に入る。その人物で初めて選ばれたら、「初めて見る顔」の出来事を出す。
4. 合う絵がなければ、同じ感情の弱い段、次に「ふつう」を使う。同じ絵が3回続かないようにする。
5. 台本つきの台詞は、感情と強さを台本に書いておく。
6. 出来事 `agent.line` が、絵の番号を運ぶ。画面は、それを出すだけ。

### 型（T-021 で、この形にした）

| 型 | 場所 | 中身 |
|---|---|---|
| `Emotion`、`Gesture`、`SpriteId`、`LookId`、`PersonalityId` など | `ids.ts` | 英小文字で始まる名前（番号）。感情の名前の一覧は、content/emotions.json が決める。前の9つの表情は、感情の名前として残した |
| `Intensity`、`Outfit`、`SpriteGroup`、`Field`、`FIELD_PRIMITIVES` ほか | `common.ts` | 強さ（1〜3）、服（default / formal / sport / off）、絵の組（base / work / outfit / close）、得意分野（song / art / story）と、最初に使える力 |
| `Sprite`、`SpriteCatalogue`、`EmotionsFile`、`SpritesFile` | `sprites.ts` | 絵の目録。close には状況が要る。close 以外は、絆の下限が 0。番号の重複と、一覧にない感情を落とす |
| `Look`、`Personality`、`Voice`、`Relation`、`Persona` | `parts.ts` | 人物の部品。見た目の年齢は18以上。`Persona` は、決まった組み合わせに名前を付けたもの（見た目・声・関係は、決まるまで省ける） |
| `LookChoice`、`LookRef`、`PersonalityChoice`、`AgentBuild` | `parts.ts` | 利用者の選択。content の100人のほか、持ち込み（custom）も表せる。つくり手を1人作る組み合わせが `AgentBuild` |
| `When`、`ScriptedLine`、`Beat`、`BondFile`、`SituationsFile`、`OutfitsFile`、`BannedFile`、`FirstSessionFile` | `behaviour.ts` | ふるまいのデータ（[director.md](director.md)）。`When` は、書ける言葉が決まっていて、知らない言葉は落ちる |
| `AgentView`（`name`、`look`、`personality`、`voiceId`、`relationId`、`emotion`、`intensity`、`spriteId`、`bond`、`gallery`） | `world.ts` | つくり手の写し。持ち込みの見た目と口調も表せる |
| `agent.line`（`emotion`、`intensity`、`gesture`、`spriteId`）、`sprite.first_seen`、`agent.renamed` | `events.ts` | 画面は、絵を選ばず、運ばれた番号の絵を出す |
| `home.create`、`shop.hire`（`build`）、`agent.rename`、`work.report_viewed`、`work.report_shared`、`project.report_wip_tapped`、`home.report_idle` | `commands.ts` | 画面が届ける事実の命令は、サーバーが、持ち主と回数を確かめて受ける |

- 台本つきの台詞の中の `{i}` は、性格の型の一人称（見た目の性別で選ぶ）に、`{call}` は、利用者の呼び方に、`{self}` は、そのつくり手の名前（利用者が付けた名前）に置き換わる（`ScriptedLine` の説明、[director.md](director.md) の1）。`{call}` と `{self}` を含む台詞には、声を付けない。`{name}` は、呼び方の提案で、利用者の名前の意味に使うので、台詞には書けない。
- 中止の合図は、ブラウザにも Node にも頼らない `AbortSignalLike`（`ports.ts`）。
