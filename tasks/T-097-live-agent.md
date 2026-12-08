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

（作業した人が埋める：変えたファイル、確かめた結果、置いた仮定、見つけたこと、型の変更願い、外に出る操作の有無）
