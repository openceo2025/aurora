---
id: T-098
title: ログインとサーバーの港（航海記録・会社・社員・家具）
model: opus
wave: 7
status: in_progress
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

（作業した人が埋める：変えたファイル、確かめた結果、置いた仮定、見つけたこと、型の変更願い、外に出る操作の有無）
