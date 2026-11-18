---
id: T-005
title: 命令と出来事の通り道
model: opus
wave: 1
status: in_progress
deps: [T-001, T-021]
owns: [apps/server/src/app.ts, apps/server/src/api/**, apps/server/src/events/**, apps/server/src/commands/**, apps/server/migrations/0040_events.sql, apps/web/src/net/**]
---

## 目的

画面とサーバーの会話を3本に決める。写し（`GET /api/view`）、出来事の流れ（`GET /api/stream`）、命令（`POST /api/command`）。以後の機能は、命令を1つ足し、出来事を出すだけで作れるようにする。

## 読むもの

- [docs/07-architecture.md](../docs/07-architecture.md)（4、5）
- `packages/contracts/src/commands.ts`、`events.ts`、`world.ts`

## やること

1. **出来事**：利用者ごとに通し番号を振って保存する。業務の更新と同じトランザクションで足す関数を用意する。
2. **流れ**：SSE。`after=<seq>` から続きを送る。接続が切れても、取りこぼさない。台詞を1字ずつ流す分は、保存せず、別の名前（`delta`）で送る。
3. **命令**：封筒を zod で検査 → 認証 → 同意の確認 → 冪等キーの確認 → 処理 → 結果。処理は `src/commands/<名前>.ts` に1ファイルずつ。登録の表に1行足すだけで増やせる。同じ冪等キーの2回目は、1回目の結果を返す。
4. **写し**：`WorldView` を組み立てる枠。まだ中身のない部分は、空で返す。
5. **画面側（`apps/web/src/net`）**：
   - 写しを読み、流れにつなぎ、出来事を順に当てて状態を更新する入れ物（store）。
   - 重複は `id` で捨てる。番号が飛んだら、写しを読み直す。知らない種類は無視する。
   - 切れたら、間隔を空けてつなぎ直す。切れている間、画面に細い帯で知らせるための状態を持つ。
   - 命令を送る関数：冪等キーを発行し、失敗したら同じキーで送り直す。
   - 偽の流れ：決めた出来事の列を、時間どおりに流す（`/lab` と試験で使う）。
6. 命令の処理は、見本として `profile.set_call_name` だけを作る。

## やらないこと

- ほかの命令の処理（それぞれの票）。
- 認証そのもの（T-002）。ここでは「認証済みの利用者」を受け取る口だけ。

## 出来上がりの条件

- 同じ出来事が2回届いても、画面の状態は1回分しか変わらない。
- 途中で切って `after` からつなぎ直すと、抜けも重複もない。
- 知らない種類の出来事が来ても、画面は止まらない。
- 同じ命令を2回送っても、効果は1回。
- 他人の流れを読めない。他人の番号を指した命令は `not_found`。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
