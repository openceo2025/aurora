---
id: T-096
title: 社員の芯（モデルが道具を選び、サーバーが確かめて実行する繰り返し）
model: opus
wave: 6
status: in_progress
deps: [T-095]
owns: [packages/contracts/src/ports.ts, packages/contracts/src/staff.ts, packages/contracts/src/staff.test.ts, packages/contracts/src/commands.ts, packages/contracts/src/events.ts, packages/contracts/src/world.ts, packages/contracts/src/index.ts, packages/contracts/src/protocol.test.ts, apps/server/src/staff/**, apps/server/migrations/0170_staff.sql, apps/server/src/gateway/requests.ts, apps/server/src/gateway/provider-call.ts, apps/server/src/gateway/gateway.test.ts, apps/server/src/gateway/README.md, apps/server/src/providers/text.ts, apps/server/src/providers/fakes.ts, apps/server/src/providers/fallback.ts, apps/server/src/providers/providers.test.ts, apps/server/src/providers/fallback.test.ts, apps/server/src/providers/README.md, apps/server/src/api/view.ts, docs/07-architecture.md]
---

## 目的

[01](../docs/01-product.md)の0の1・2：Aurora は、AIエージェントを体験する場所。利用者は、社員（AIエージェント）に話して任せる。

その芯を、サーバーに作る。モデルが自分で道具を選び、サーバーが権限・原価・作業場の範囲を確かめて実行し、結果をモデルに返す。これを、終わるまで繰り返す（Codex や Claude Code と同じ形。[07](../docs/07-architecture.md)の8）。

第6波の終わりの姿は、「実AIの社員が、頼みから文書を作り、自分で読み直して直す」こと（[09](../docs/09-plan.md)）。この票では、偽の提供元でそこまで通す。実AIでの確かめは T-097（`live:agent`）。

## 読むもの

- AGENTS.md、[docs/01-product.md](../docs/01-product.md) の0と6、[docs/07-architecture.md](../docs/07-architecture.md) の5・6・8・9、[docs/09-plan.md](../docs/09-plan.md) の第6波。
- T-083 の報告（DeepInfra の道具の呼び出し。GLM-5.3-Flash も対応、道具の結果は型どおり）。`apps/server/src/providers/tool-probe.ts`。
- `apps/server/src/gateway/`（関門、冪等キー、原価の上限）、`apps/server/src/harbour/`（命令・写し・ワーカーの形）、`apps/server/src/providers/text.ts`（流しながら受け取る）。

## 決まっていること

- 名前：新しい社員の仕組みは `staff` と呼ぶ（旧入口の `agent`・`agents` と分ける）。モジュールは `apps/server/src/staff/`、型は `packages/contracts/src/staff.ts`。
- 作業場は（利用者、会社、作品）ごと。作品は、ファイルの集まり。ファイルの版を、サーバーが追記で持つ。
- 1回の頼み（run）の流れ：
  1. 利用者の頼みを、社員の指示（人格）と一緒にモデルへ送る。机の道具を渡す。
  2. モデルが道具を呼んだら、サーバーが道具の決まりを確かめて実行し、結果を道具の返事としてモデルに返す。道具の失敗（ないファイル、直す文が見つからない、パスの決まり違反）も、返事として返して続ける。
  3. モデルが道具を呼ばずに返事をしたら、それが利用者への報告。頼みは終わる。
- 机の道具（[07](../docs/07-architecture.md)の8の「机：読む・書く・一覧」）：
  - `list_files`：作品のファイルの一覧（パス、版、字数）。
  - `read_file`：ファイルを読む。20,000字を超える分は切り、切ったことを書く。
  - `write_file`：ファイルを作るか、全体を書き換える。新しい版になる。
  - `edit_file`：ファイルの中のちょうど1か所の文を、別の文に置き換える。見つからない・2か所以上あるときは失敗を返す。新しい版になる。
  - メモと予定は T-102。パソコンほかの家具は後の票。
- ファイルの決まり（土台。内容は調べない）：
  - パスは1〜120字。区切りは `/`。先頭の `/`、`.` と `..` の段、制御文字、`\` は使えない。深さは4段まで。日本語の名前を使える。
  - 1ファイル20,000字まで、1作品50ファイルまで。文字だけ（UTF-8）。
- 上限（1回の頼み）：
  - モデルの呼び出しは12回まで。1回の返事の道具の呼び出しは8つまで。
  - 原価は0.05ドル（50,000マイクロドル）まで。次の呼び出しの見込みを足して超えるなら、呼ばずに止める。
  - 上限で止めたら、頼みは `stopped`（理由 `limit`）。それまでのファイルは残る。
- 呼び出しは、どれも生成の関門を通す。冪等キーは `staff:<頼み>:<何回目>`。結果は置き場に保存する（メモリだけの呼び出しは使わない）。途中でサーバーが落ちても、同じキーで続きから進め、同じ呼び出しを二重に払わない。
- 道具の実行は、ファイルの版と道具の返事と出来事を、同じトランザクションで足す。同じ道具の呼び出しを二度実行しない（呼び出しの番号で見分ける）。
- 止める：利用者はいつでも止められる（`staff.stop`）。止めたら次の呼び出しをしない。すでに送った呼び出しの原価は、関門が今までどおり確定する。
- 社員ごとに、進める頼みは1つ。同じ会社で進めている頼みがあれば、新しい頼みは断る（`busy`）。会社が違えば同時に進む。ワーカーは、頼みの行を固定して（`for update skip locked`）、複数で回しても二重に進めない。
- 続きから：止めた・終わった作品に新しい頼みを出すと、同じ作業場のファイルと、その作品の前の頼みと報告（新しい順に3つまで）をモデルに渡す。
- 社員の指示（人格）：
  - 最初の会社（汐風制作室）の社員「澪」。口調は穏やか。画面の既定（`apps/web/src/features/world/game.ts`）と合わせる。会社と社員のサーバーへの移し替えは T-098。
  - 入れること：AIの社員であること、名前と会社と口調、机の道具でできること、働き方（ファイルを見て、書いて、自分で読み直して直し、最後に何をどこに作ったかを短く報告する）、材料が足りなければおすすめで決めて進め、決めたことを報告に書く（[01](../docs/01-product.md)の6の1「確認しに来ない」）。
  - 守る製品の決まり：AIであることを隠さない、「稼げる」と言わない、お金を求めない（01の6の2・3・4）。
  - 内容の制限は書かない（01の0の5）。作るものは自由で、ファイルはそのものの名前で呼ぶ。
- DeepInfra の道具の呼び出し：
  - OpenAI 互換の `tools`（`type: function`）と `tool_choice: auto` を使う。流しながら受け取り、`tool_calls` の差分を番号ごとにつなぐ。
  - 道具を渡すときは、DeepInfra の案内（T-083）に合わせて、指示をシステムの指示ではなく最初の利用者の発言の頭に置く。
  - 道具を呼んだ返事は、本文が空でもよい。終わりの理由 `tool_calls` を受け付ける。
- 接続口の型（`ports.ts`）を変えてよい：文章の依頼に `tools`、返事の終わりに `toolCalls`、発言に「道具の返事」（`role: "tool"`）と「道具を呼んだ返事」（`assistant` の `toolCalls`）を足す。今までの使い方は変えない。
- 型を足してよい：`staff.ts`（番号、写し）、`commands.ts`（`staff.ask`・`staff.stop`）、`events.ts`（`staff.run_changed`・`staff.file_changed`）、`world.ts`（写しの `staff`）。
- 費用：いまは無料（予約0E）で、原価は台帳に記録する（港の文章と同じ）。料金の形は T-108。
- 通常起動へのつなぎ込み（`story-runtime.ts`）と画面は、この票ではしない（T-098・T-099）。試験は `buildApp` に命令と写しを渡して HTTP で通す。

## やること

1. 型（`packages/contracts`）：
   - `ports.ts`：道具の定義、道具の呼び出し、道具の返事の発言、返事の終わりの `toolCalls`。
   - `staff.ts`：`StaffWorkId`・`StaffRunId`、作品の写し（題、ファイルの一覧）、頼みの写し（状態、頼み、報告、使った道具の流れ、止めた理由）、`StaffView`。
   - `commands.ts`・`events.ts`・`world.ts`・`index.ts`：命令2つ、出来事2つ、写しの `staff` を足す。`events.ts` の `harbour.consult_changed` の注記「審査を通った発言」を、T-095 に合わせて直す。
2. 接続口の部品（`providers/`）：`text.ts` で道具を送り、流れてくる `tool_calls` をつないで、終わりに返す。`fallback.ts` は道具の呼び出しもそのまま控えに渡す。`fakes.ts` の偽の文章は、今までどおり。
3. 関門（`gateway/`）：文章の依頼の形（zod）に道具と道具の発言を足す（発言の数の上限を100に上げる）。道具を渡した依頼の結果は、本文と道具の呼び出しを JSON で保存する。
4. 社員（`apps/server/src/staff/`）：
   - 表（`0170_staff.sql`）：作品、頼み、発言（利用者・社員・道具の返事）、ファイルの版。利用者ごとに分ける。同じ会社で進める頼みは1つ（部分一意の索引）。
   - 命令：`staff.ask`（頼みと作品の番号は画面が発行。同じ番号・同じ内容の再送は1回として扱う）、`staff.stop`。
   - ワーカー `workOne`：進める頼みを1つ選び、次の1手（呼び出しを出す、結果を受け取る、道具を1つ実行する、終える）だけ進める。
   - 写し `read`：本人の作品と頼み（新しい順に20まで）。
   - 指示（人格）と机の道具の定義・実行。
   - `localStaffModel`：外部のAIを呼ばない模擬の社員（一覧→書く→読む→直す→報告）。試験と、あとの試しの部屋で使う。
5. 試験（偽の提供元、オフライン）：
   - 社員が頼みから、一覧→書く→読む→直す→報告まで通る。ファイルの版が残り、出来事が出て、原価が台帳に確定する。
   - 止めると、次の呼び出しをしない。
   - 新しい実体で続けても、同じ呼び出しを二重に払わない（提供元の呼び出しの回数で確かめる）。
   - 手数と原価の上限で止まる。道具の失敗はモデルに返して続く。
   - 2つのアカウントで、作品・ファイル・頼み・出来事が交差しない。同じ会社の2つ目の頼みは断る。
   - DeepInfra の形：`tools` と `tool_choice` を送り、指示を最初の発言に置き、流れてくる `tool_calls` をつなぎ、道具の返事を送る。
   - 今までの文章の依頼（道具なし）は、送る中身も結果も変わらない。
6. 文書：`docs/07-architecture.md` の5（表）と8（実際の形）、`apps/server/src/staff/README.md`（新規）、gateway と providers の README。

## やらないこと

- 実AIを呼ぶこと（T-097）。
- 通常起動へのつなぎ込みと画面（T-098・T-099）。
- メモと予定、パソコン、ほかの家具（T-102 以降）。
- 港の相談（`harbour/`）を外すこと。社員の画面ができたら、どちらを残すかを第7波で決める。
- 内容の審査や制限（01の0の5）。

## 出来上がりの条件

- 偽の提供元で、社員が頼みから文書を作り、自分で読み直して直し、報告して終わる。ファイルの版、出来事、台帳の原価が残る。
- 止める、上限、道具の失敗、途中からの続き、利用者の分離が、試験で確かめられている。
- 同じ呼び出しを二重に払わない。
- 道具なしの文章の依頼は、今までと同じに動く。
- 文書と型が実装と合う。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

（作業した人が埋める：変えたファイル、確かめた結果、置いた仮定、見つけたこと、型の変更願い、外に出る操作の有無）
