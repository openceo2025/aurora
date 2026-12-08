---
id: T-097
title: 実AIで社員を通す道具（live:agent）
model: opus
wave: 6
status: in_progress
deps: [T-096]
owns: [apps/server/src/staff/live-agent.ts, apps/server/src/staff/live-agent.test.ts, apps/server/src/staff/README.md, apps/server/package.json, docs/setup/local.md]
---

## 目的

第6波の終わりの姿「実AIの社員が、頼みから文書を作り、自分で読み直して直す」（[09](../docs/09-plan.md)）を、実接続1回で確かめる道具を作る。

T-096 の社員の芯を、DeepInfra の標準のモデル（GLM-5.3-Flash）で通し、道具の呼び出しが通るか、原価、時間、入力の長さの伸び方を測る。だめなら、控えのモデル（DeepSeek V4.1 Flash）と比べて決める。

## 読むもの

- AGENTS.md、[docs/09-plan.md](../docs/09-plan.md) の第6波、T-096 の票と報告、`apps/server/src/staff/README.md`。
- `apps/server/src/harbour/live-harbour.ts`（実AIで通す道具の形）、`apps/server/src/providers/house.ts`。

## 決まっていること

- 命令：`corepack pnpm --filter @aurora/server run live:agent -- --run`。`--run` がなければ何もしない。オーナーが了承したときだけ実行する。
- `--fallback` を付けると、控えのモデルを標準にして1回試す（比べるため。控えへの切り替えはしない）。
- メモリのDB（PGlite）と試験用の利用者で、`staff.ask` を HTTP で送り、関門と社員のワーカーを回して、頼みが終わるまで進める。
- 頼みは、文書を作り、読み直して直すことを含む1つ：「港の朝市の案内を作ってください。書いたら読み直して、直すところを直してから報告してください。」
- 提供元：DeepInfra（`createHousePorts`）。`.env` は `live:harbour` と同じ（`TEXT_HOUSE_API_KEY`、`TEXT_HOUSE_MODEL`、あれば `TEXT_HOUSE_FALLBACK_MODEL`）。
- 費用：予約0E。関門の見積もりは1回の呼び出し0.01ドル、この流し全体の上限0.1ドル。社員の上限は既定（呼び出し12回、原価0.05ドル）。
- 画面に出すもの（中身なし）：モデル、頼みの状態・止めた理由・失敗の理由、呼び出しの数、道具ごとの成功と失敗の数、書いたあとに読み直したか、直したか、ファイルの数と字数と版の数、報告の字数、原価、入力と出力のトークン、控えに切り替えた回数、生成の仕事・予約・確定・予約の戻りの数、呼び出しの失敗（種類と理由の符号）、時間（最初の返事まで、全体）、呼び出しごとの入力トークン（伸び方を見るため）。
- 全文（使った道具の流れ、報告、ファイルの中身）は `.data/evals/agent-<時刻>.md` に書く（Git に入らない）。
- 合格：頼みが `done`、`write_file` が1回以上通り、そのあと同じファイルを `read_file` で読み、そのあと `edit_file`（か同じファイルの書き直し）が通る、報告が空でない、仕事の数＝呼び出しの数、予約＝確定、戻り0。
- 鍵・接続先・指示・応答の中身を、例外と画面の出力に含めない。

## やること

1. `live-agent.ts`：上の流しと、結果のまとめ、合格の判定。
2. 試験（偽の DeepInfra。`fetch` を差し替え、道具の呼び出しを流しながら返す応答を作る）：
   - 鍵やモデルの単価がなければ、通信を始めない。`--run` がなければ何もしない。
   - 一覧→書く→読む→直す→報告で合格する。送る中身が DeepInfra の形（`tools`、`tool_choice`、指示を最初の発言に、道具の発言）になっている。
   - 読み直さない・直さない社員は不合格。呼び出しが失敗したら、種類と理由の符号が出て、中身は出ない。
   - `--fallback` で控えのモデルを標準にする。
3. `apps/server/package.json` に `live:agent`。`apps/server/src/staff/README.md` と `docs/setup/local.md` に使い方。
4. オーナーの了承を得て、1回実行する。結果を報告に書く。だめなら、了承の範囲で `--fallback` を1回試して比べ、どちらを標準にするかの案を書く。

## やらないこと

- 社員の芯（T-096）の作り直し。実行して見つけたことは、報告の「見つけたこと」に書く。
- 通常起動へのつなぎ込みと画面（T-098・T-099）。
- 内容の審査や制限（01の0の5）。

## 出来上がりの条件

- 偽の DeepInfra で、合格と不合格の判定、失敗の出し方、`--run` と `--fallback` が試験で確かめられている。
- 実接続1回の結果（合格か、原価、時間、トークン）が報告にある（オーナーの了承があったとき）。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

### 変えたファイル

- `apps/server/src/staff/live-agent.ts`（新規）：実AIで社員を1回通す流し。メモリのDBと試験用の利用者で `staff.ask` を HTTP で送り、生成の関門と社員の `workOne` を、頼みが `working` でなくなるまで回す（既定で10分まで）。結果のまとめ（`AgentTrialSummary`）、合格の判定（`agentPassed`・`reviewed`）、命令の入口（`main`。`--run`・`--fallback`）。全文は `.data/evals/agent-<時刻>.md`。
- `apps/server/src/staff/live-agent.test.ts`（新規）：偽の DeepInfra（`fetch` を差し替え、道具の呼び出しを断片に分けて流す）で6件。
- `apps/server/package.json`：`live:agent`。
- `apps/server/src/staff/README.md`：「実AIでの試し」。
- `docs/setup/local.md`：「社員（AIエージェント）を実AIで通す（T-097）」。

### 確かめた結果

- `corepack pnpm run gate`：通った（タスク票から空白まで全段）。
- 試験（`live-agent.test.ts`、6件）：
  - `--run` がなければ何もしない（終了コード1）。鍵・モデル・（`--fallback` のときの）控えのモデルがない、モデルの単価がないときは、通信を始めない（`fetch` が呼ばれない）。
  - 一覧→書く→読む→直す→報告で合格する（呼び出し5、仕事5、予約5、確定5、戻り0、呼び出しごとの入力トークン5つ）。送る中身は `tools`（4つの道具）・`tool_choice: "auto"`・温度0.4・出力6,000、指示は最初の利用者の発言の頭、社員の返事（`tool_calls`）と道具の発言（`tool_call_id`）が DeepInfra の形。全文のファイルに報告とファイルの中身があり、画面のまとめには中身・鍵・接続先がない。
  - 書いて報告するだけの社員は、`done` でも不合格。`reviewed` は、2つ目に書いたファイルの読み直しと直しも数え、失敗した書き込みと、読み直す前の直しは数えない。
  - 3回目の呼び出しが HTTP 500 なら、頼みは `failed`（`provider_unknown`）、予約の戻り1、`failures` は `unknown`／`http_500`、不合格。応答の中身はまとめに出ない。
  - 2回目の呼び出しで標準が429を返すと、その呼び出しだけ控えで続け（`fallbacks` 1）、次の呼び出しは標準に戻る。合格。
  - `--fallback` では、すべての呼び出しが控えのモデルに行き、まとめのモデルは控え・控えなし、終了コード0。
- 実接続：まだ（オーナーの了承待ち）。

### 置いた仮定

- 費用は live:harbour と同じ形：予約0E、換算と上乗せは1ドル150円・2.5倍。関門の見積もりは1回0.01ドル、利用者と全体の上限は0.1ドル（この流し全体）。社員の上限（呼び出し12回、0.05ドル）は既定のまま。
- 「読み直して直す」は、書いたどのファイルでもよい（最初に書いたファイルに限らない）。直したかは、読み直しのあとに同じファイルへの `edit_file` か `write_file` が通ったかで見る。中身が良くなったかは見ない。
- 「呼び出しの数」は社員の返事の数（`staff_messages` の `assistant`）。生成の仕事の数（`generation_jobs`）と同じなら、呼び出しが二重になっていない。
- 呼び出しごとの入力トークンは、提供元が返した使用量から取る。控えで答えた呼び出しも数え、失敗した呼び出しは数えない。
- 時間切れ（10分）なら、状態は `working` のまま出して不合格にする。

### 見つけたこと

- 失敗の理由の符号を作る `failureDetail` が `harbour/live-harbour.ts` にあり、社員の試しが港の試しの部品を借りている。三つの試し（harbour・consult・agent）の、使った量と失敗を残す包み（`watch`）も同じ形。直さずに残す（`providers` へ移す候補）。

### 型の変更願い

なし。

### 外に出る操作

なし（実接続は、オーナーの了承のあとに1回）。
