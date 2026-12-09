---
id: T-098
title: ログインとサーバーの港（航海記録・会社・社員・家具）
model: opus
wave: 7
status: done
deps: [T-096, T-097]
owns: [packages/contracts/src/harbour.ts, packages/contracts/src/harbour.test.ts, packages/contracts/src/staff.ts, packages/contracts/src/staff.test.ts, packages/contracts/src/commands.ts, packages/contracts/src/events.ts, packages/contracts/src/world.ts, packages/contracts/src/index.ts, packages/contracts/src/protocol.test.ts, apps/server/migrations/0180_harbour_records.sql, apps/server/src/harbour/**, apps/server/src/staff/**, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/index.ts, apps/server/src/projects/local-preview.ts, apps/server/src/projects/story-startup.test.ts, apps/server/src/api/view.ts, apps/web/src/features/world/**, apps/web/src/net/reduce.ts, apps/web/src/net/store.test.ts, docs/07-architecture.md, docs/setup/local.md]
---

## 目的

第7波の終わりの姿「ログインして社員に頼むと、社員が机で働き、できた文書を開ける」（[09](../docs/09-plan.md)）の土台を作る。

ログインした利用者の港（航海記録・会社・社員・家具・コイン）をサーバーに持ち、画面の港をサーバーで動かす。端末に保存した記録は、初回に取り込むか、新しく始めるかを選ぶ。港で作りたいものを書くと、社員（T-096）に頼む。

## 読むもの

- AGENTS.md、[docs/01-product.md](../docs/01-product.md) の0・4・6、[docs/09-plan.md](../docs/09-plan.md) の第7波、T-096・T-097 の報告。
- `apps/web/src/features/world/`（`game.ts`・`files.ts`・`save.ts`・`Island.tsx`・`Harbour.tsx`）：いまの端末の港。
- `apps/server/src/harbour/`、`apps/server/src/staff/`、`apps/server/src/projects/story-runtime.ts`・`local-preview.ts`、`apps/server/src/auth/`、`apps/web/src/features/entry/`、`apps/web/src/net/`。

## 決まっていること

### 記録（`0180_harbour_records.sql`）

- `harbour_records`：利用者ごとに1つ。名前（1〜20字、改行・制御文字なし）、進み（`arrival`・`partners`・`founding`・`harbour`）、相棒（`founding` のとき）、歓迎のあいさつを出すか（`welcome`）、始め方（`new`・`device`）、作った時刻・変えた時刻。
- `harbour_companies`：（利用者、会社）。会社は `studio`・`west`・`quay`・`hill`。会社の名前（1〜42字）、社員の名前（1〜42字）、顔（澪・カイ・航・凪・蓮）、口調（穏やか・気さく・端的）、こだわり（180字まで）、あいさつ（150字まで）、立ち絵（webp の data URL、650,000字まで）。
- `harbour_furniture`：（利用者、家具）。いまは `archive`（資料棚）と `telescope`（望遠鏡）。机は最初からあるので記録しない。
- 社員の作品（`staff_works`）に、街に出した時刻を足す。
- コインはサーバーの台帳（`changeCoinsIn`。追記だけ、冪等キーつき）。
  - 開業支度金 +100（`milestone`、`harbour:welcome`）。
  - 会社の設立（`spend`、`harbour:build:<空地>`）、家具（`spend`、`harbour:furniture:<家具>`）。
  - 街に出したお祝い +120（`milestone`、`staff:<作品>:release`）。
  - 取り込み（`adjust`、`harbour:import`）。
- 決まりの数は、端末の港と同じ。
  - 空地：運河西は120コインで、街に出した作品1つから。波止場は180コインで2つから。丘は240コインで3つから。
  - 望遠鏡：30コインで、街に出した作品1つから。資料棚：40コインで、街に出した作品1つと会社2つから。
  - 数と5人の相棒（名前・役・口調）は `packages/contracts/src/harbour.ts` に置き、端末の港（`game.ts`）とサーバーで同じものを使う。

### 命令（失敗の符号は今のもの）

| 命令 | すること |
|---|---|
| `harbour.begin {player}` | 記録がなければ作る（`arrival`） |
| `harbour.listen` | `arrival` → `partners` |
| `harbour.choose {partner}` | `partners` → `founding` |
| `harbour.reconsider` | `founding` → `partners` |
| `harbour.found {name}` | `founding` → `harbour`。最初の会社 `studio` を、相棒の名前・顔・口調で作る。支度金100。歓迎を立てる |
| `harbour.rename {player}` | 名前を変える |
| `harbour.greeted` | 歓迎を下ろす |
| `harbour.build {plot, name}` | 空地に会社を建てる。社員の顔は空地の顔。使われていれば、空いている顔（端末の港と同じ） |
| `harbour.place {item}` | 家具を置く |
| `harbour.customize {companyId, agent, face, tone, preference, greeting?, portrait?}` | 会社の社員を変える |
| `harbour.import {record}` | 記録がないときだけ、端末の記録を取り込む |
| `staff.release {workId}` | 社員の作品を街に出す。1作に1回、お祝い120コイン |

- 失敗の符号：進みと合わない命令は `not_accepted`、ない会社・作品は `not_found`、条件が足りないときは `locked`、コインが足りないときは `not_enough_coins`。同じ命令番号の再送は1回として扱う（今の仕組み）。
- 取り込み（`harbour.import`）で持ち込むもの：
  - 名前、進み、相棒、歓迎、会社（立ち絵を除く）、家具、コインの残高（0〜1,000,000）。
  - 作品は100まで。各作品は社員の作品になり、本文は `本文.md`（前の版は前の版として、20まで）、資料は `メモ.md`。街に出した作品は街に出したまま（お祝いのコインは残高に含まれるので、足さない）。
  - 以前の記録（`legacy`）は、画面で名前を聞いてから送る。
  - 立ち絵は、取り込みのあとに、画面が会社ごとに `harbour.customize` で送る（1回の命令を1MiBに収めるため）。
  - 取り込んでも、端末の記録は消さない。
- `staff.release` で街に出せるのは、ファイルが1つ以上あり、進めている頼みがない作品。

### 写しと出来事

- 写しの `harbour` に、記録（`record`。なければ `null`）を足す：名前、進み、相棒、歓迎、始め方、会社（立ち絵は、あるかどうかと版だけ）、家具、街に出した作品の数。
- 立ち絵は `GET /api/harbour/portraits/:company`（本人だけ。webp）で読む。
- 社員の作品の写しに、街に出した時刻を足す。
- 出来事：記録・会社・家具が変わったら `harbour.record_changed {record}`。作品を街に出したら `staff.work_changed {work}`。コインは台帳の `wallet.changed`。どれも状態の変更と同じトランザクションで足す。

### 社員

- `staff.ask` の会社は、記録にある会社。なければ `not_found`。
- 社員の指示の人格は、その会社の社員の名前・会社の名前・口調・こだわりから作る（T-096 の見つけたこと：人格を1か所に）。
- 記録の仕組みをつながない環境（社員だけの試験、`live:agent`）は、今までどおり最初の制作室の澪。

### 通常起動

- `story-runtime.ts` で港をつなぐとき（ローカルの試用 `AURORA_LOCAL_STORY=1`、実AIの `AURORA_LIVE_HARBOUR=1`）、記録と社員もつなぐ（命令、写し、ワーカー）。
- ローカルの試用の社員は模擬の社員（`localStaffModel`）。外部のAIは呼ばない。

### 画面

- `/` と `/home` ほか港の経路は、次の順で決める。`/lab/world` は今までどおり端末の港（サーバーなしで見られる）。
  1. ログインの状態（`/api/auth/entry`）が読めない、またはログインが用意されていない（`login` で `available: false`）なら、端末の港。
  2. ログインが要る（`login` で `available: true`、`invite`、`consent`）なら、`/account` へ。
  3. `ready` で、写しに `harbour` があれば、サーバーの港。なければ端末の港。
- サーバーの港の入口（タイトル）：
  - 記録があれば「続きから」。
  - なければ「はじめから」。この端末に記録があれば「この端末の記録を取り込む」を出す。記録を選び、確かめてから取り込む。
- 港の画面（`Harbour.tsx`）は、写しから端末の港と同じ形（`Town`）を作って見せる。
  - 作りたいもの（依頼）を書くと `staff.ask`。街に出すは `staff.release`。会社・家具・社員の設定・名前は、それぞれの命令。
  - 作品の本文は、社員の報告。進めている間は、作業中と出す。
  - 手で直すことと資料（メモ）は、サーバーの港では出さない（開く画面は T-101）。
- 画面の更新は、写しと出来事（`createWorldStore`）。

## やること

1. 型（`harbour.ts`・`staff.ts`・`commands.ts`・`events.ts`・`world.ts`）と、その試験。
2. `0180_harbour_records.sql`、記録の命令と写し、立ち絵の経路、取り込み、`staff.release`。社員の人格を会社から作る。
3. 通常起動とローカルの試用につなぐ。
4. 画面：港の経路の決め方、サーバーの港の入口と取り込み、写しから `Town` を作る、命令へのつなぎ。
5. 試験：
   - サーバー：記録の進み、会社と家具の決まりとコイン（足りない、条件が足りない、二重にならない）、取り込み（1回だけ、形の検査、コイン、作品とファイル、立ち絵）、利用者の分離、社員の人格、街に出したお祝いが1回、通常起動のつなぎ。
   - 画面：経路の決め方、入口（記録なし・記録あり・取り込み）、写しから `Town`、依頼が `staff.ask` になる。
6. `docs/07-architecture.md`、`docs/setup/local.md`、各 README。

## やらないこと

- 社員と話す画面（T-099）、街の動き（T-100）、できたものを開く画面（T-101）。
- 港の相談と港の作品の文章（`harbour.talk`・`harbour.accept_plan`・`harbour.commission` ほか）を外すこと（第7波の終わりに、別の票）。
- 記録を消して始め直すこと。
- 見積もりを依頼の長さに合わせること（T-108 の月の枠で）。
- 内容の審査や制限（01の0の5）。

## 出来上がりの条件

- ローカルの試用（`AURORA_LOCAL_STORY=1`）で、`/home` から、はじめから会社を開くか、端末の記録を取り込み、作りたいものを書くと、模擬の社員が作品を作り、街に出すとコインが増える（試験で確かめる）。
- 上の「試験」がある。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

作業：Claude Opus 5.5（2026-12-09）。

### 変えたファイル

- 型（`packages/contracts`）：
  - `harbour.ts`：航海記録の写し（`HarbourRecordView`）、取り込みの形（`HarbourImport`）、5人の相棒（`harbourCast`）、空地・家具・支度金・お祝いの数。
  - `commands.ts`：`harbour.begin`・`listen`・`choose`・`reconsider`・`found`・`rename`・`greeted`・`build`・`place`・`customize`・`import`、`staff.release`。
  - `events.ts`：`harbour.record_changed`、`staff.work_changed`。`staff.ts`：作品の `releasedAt`。
  - 試験は `harbour.test.ts`。
- サーバー：
  - `migrations/0180_harbour_records.sql`：`harbour_records`・`harbour_companies`・`harbour_furniture`。`staff_works.released_at`、`staff_runs.persona`。取り込んだファイルのために `staff_files.run_id` を空にできるようにした。
  - `harbour/record.ts`・`record-commands.ts`・`portraits.ts`：記録の命令と写し、取り込み、立ち絵の経路、会社からの人格（`companyPersona`）。`harbour/index.ts` でつなぐ。
  - `staff/`：`staff.ask` の会社を記録から引き、人格を頼みに写す（`persona.ts`・`records.ts`・`index.ts`）。`staff.release`（`commands.ts`）。
  - `projects/story-runtime.ts`・`index.ts`・`local-preview.ts`：港をつなぐとき、記録と社員（命令、写し、ワーカー、立ち絵の経路、関門の `canRun`）もつなぐ。ローカルの試用の社員は模擬の社員。
- 画面（`apps/web/src/features/world/`）：
  - `Island.tsx`：港の経路（`Gate`）。決まるまでもタイトルの文字を出す。`/lab/world` は端末の港のまま。
  - `Online.tsx`：サーバーの港の入口（続きから・はじめから・この端末の記録を取り込む）と、序章・港の切り替え。
  - `server.ts`：写しから `Town` を作る、操作と序章の操作を命令にする、取り込みの形と立ち絵の命令を作る。
  - `Prologue.tsx`：序章を `Island.tsx` から分けた（端末とアカウントで共有）。
  - `Harbour.tsx`・`Panels.tsx`：サーバーの港の表示。「<社員>に頼む」、作業中、報告とファイル名、手で直すことと資料を出さない、街に出せるのは作業が終わってファイルがあるときだけ。
  - `game.ts`・`files.ts`：決まりの数と相棒を contracts から取る。作品の番号を UUID に（`newWorkId`）。表示の補助を共有。`opening.css`：記録がないときの案内と取り込みの画面。
  - `net/reduce.ts`：`harbour.record_changed`・`staff.*` の出来事を写しに当てる。
- 文書：`docs/07-architecture.md`（8 に「港の記録とサーバーの港」、表・経路・図）、`docs/setup/local.md`（「ログインしてサーバーの港で社員に頼む」）、`apps/server/src/harbour/README.md`・`apps/server/src/staff/README.md`。
- 票：触ってよい場所に `apps/server/src/projects/index.ts` を足した（社員の `canRun` を関門に渡す口が、ここにしかなかったため）。

### 確かめた結果

- `corepack pnpm run gate`：通った（型 167・core 53・content 16・画面 156・サーバー 244（3は飛ばす）、データ、ビルド、空白）。1回目は、子プロセスを使う試験2つ（`gateway/crash.test.ts`・`projects/restart.test.ts`）が20秒の待ちを超えて落ちた。2つだけでも、サーバーの試験全体でも通り、2回目の gate は通った（見つけたこと）。
- ブラウザ（アプリ内のブラウザ、`AURORA_LOCAL_STORY=1` の試用、外部のAIなし）で、PC幅とスマホ幅（375×812）で通した：
  - `/lab/world` で端末の記録（会社1つ、街に出した作品1つ、220コイン）を作り、`/` の「この端末の記録を取り込む」で選んで確かめて取り込む → 会社・作品・220コインのサーバーの港が開く。
  - 社員に頼む → 「作業中」で「街に出す」が押せない → 数秒で報告とファイルが届き、押せる → 街に出すと340コイン。運河西に会社を建てて220、資料棚を置いて180。
  - 読み込み直すと、タイトルに記録が出て「続きから」で港に戻る。
  - 記録を消した新しい試用で、スマホ幅で「はじめから」→ 名前 → 相棒 → 会社 → 歓迎。歓迎を抜けて読み込み直すと、歓迎は出ない（`harbour.greeted`）。
  - サーバーが起動しきる前に開くと、ログインの状態が読めず（502）、端末の港になる（決まりのとおり）。
  - このときに直したもの：取り込む記録の一覧で名前が暗く読みにくかった（シートのボタンの色が勝っていた）。報告のない作品が「<社員>の報告」と出ていた。
- 試験（このタスクで足したもの）：
  - サーバー `harbour/record.test.ts`（6）：記録の進みと再送、順番の違う命令、空地と家具の条件とコイン（足りない・条件が足りない・二重にならない）、会社から作る人格と頼みへの写し、街に出したお祝いが1回（作業中・ファイルなしは出せない）、取り込み（1回だけ、形、残高、作品とファイルの版）、立ち絵（本人だけ、省く・替える・外す）、どれもほかの利用者から見えないこと。
  - `projects/story-startup.test.ts`：ローカルの試用（`AURORA_LOCAL_STORY=1` と同じ組み立て）で、名前から会社を開き、作りたいものを頼むと模擬の社員が作品を作り、街に出すとコインが220（支度金100＋お祝い120）になる。実AIのつなぎ（DeepInfra は偽の部品）でも、社員への依頼に会社の人格（相棒の名前と会社の名前）が入り、立ち絵の経路がある。
  - 型 `harbour.test.ts`（15）。画面 `server.test.ts`（14：経路の決め方、写しから `Town`、操作から命令、取り込みの形）、`Online.test.tsx`（10：端末の港・`/account`・サーバーの港への経路、記録なしで「はじめから」、端末の記録を選んで確かめてから取り込み立ち絵を送る、以前の記録は名前を聞く、記録ありで「続きから」→頼むと `staff.ask`）、`net/store.test.ts`（2：出来事の当て方）。
- 試験とブラウザで確かめたのは、上の性質だけ。実機のスマホでの操作感と、実AIでの社員の働きは確かめていない（実AIの呼び出しはしていない）。

### 置いた仮定

- 取り込みは、アカウントに記録がないときだけ出す。記録があるときは出さない（サーバーも `not_accepted`）。始め直しはしない（票のやらないこと）。
- 取り込んだ作品の時刻は、端末の並びを保つため、取り込んだ時刻から1ミリ秒ずつ前にずらす。題は40字で切る（社員の作品の題の上限）。残高は0〜1,000,000に収める。
- 立ち絵を送れなかった会社があっても、取り込みは済ませ、「社員の設定から選び直してください」と知らせる。
- サーバーの港のコインの頁は「いまの残高」1行（写しに台帳の明細がないため）。
- 序章の途中（到着・相棒・開業の準備）の記録は、端末と同じ序章の画面で続ける。
- 命令が通ったあとは、記録が出来事で届くまで「航海記録を開いています」で待つ（写しと出来事で更新する決まり）。

### 見つけたこと

- 取り込んだ作品と社員が作った作品の中身（ファイル）は、港の画面では開けない。写しにファイルの中身がないので、本文は社員の報告か「ファイルを開く画面は、準備しています。」とファイル名になる。開く画面は T-101。取り込んだ作品の文章が見えないのは、取り込んだ人には寂しいので、T-101 で先に扱うとよい。
- ログインしている人でも、サーバーに一時的につながらないと端末の港に入る（票の決まり）。そこで進めた分は端末の記録になり、アカウントには入らない。本番の前に、つながらないときの見せ方（待つ、知らせる）を決めるとよい。
- 子プロセスを使う試験2つ（`gateway/crash.test.ts`・`projects/restart.test.ts`）は、ほかの試験と並ぶと20秒の待ちを超えることがある（試験の中にも、並ぶと遅くなると書いてある。T-084）。このタスクで PGlite を使う試験が増え、並ぶ負荷も増えた。gate で続けて落ちるようなら、待ちを延ばすか、この2つを別に流す。
- サーバーの港の入口は、サーバーなしの試しの部屋では見られない（`/lab/world` は端末の港のまま、と票が決めている）。見られるようにするには、港の命令をまねる偽のサーバーが要る。
- 前の形の港の作品と相談（`harbour.commission`・`harbour.talk` ほか）は残っていて、会社は `studio` だけ。サーバーの港の画面は使わない（外すのは第7波の終わりの別の票）。
- jsdom には `showModal`・`matchMedia`・`requestAnimationFrame` がないので、`Online.test.tsx` で補った。ほかの画面の試験でも要るなら、`src/test-setup.ts`（このタスクの外）に置くとよい。

### 型の変更願い

なし。contracts は、票の触ってよい場所の範囲で変えた。

### 外に出る操作

なし（外部のAIの呼び出し、GitHub への押し出し、配置はしていない）。
