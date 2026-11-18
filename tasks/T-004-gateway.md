---
id: T-004
title: 生成の関門と待ち行列
model: opus
wave: 1
status: in_progress
deps: [T-001, T-003]
owns: [apps/server/package.json, apps/server/src/gateway/**, apps/server/src/providers/**, apps/server/src/jobs/**, apps/server/migrations/0030_jobs.sql, content/prices.json]
---

## 目的

外部のAIを呼ぶ道を一本にする。上限、検査、支払い、失敗の戻しが、どの呼び出しでも必ず同じ順で起きる。

## 読むもの

- [docs/07-architecture.md](../docs/07-architecture.md)（6、8、9）
- [docs/06-economy.md](../docs/06-economy.md)（2、6、8）
- [docs/providers.md](../docs/providers.md)
- `packages/contracts/src/ports.ts`

## やること

1. **関門**：`上限の確認 → 入力の検査 → 予約 → 外部サービス → 出力の検査 → 保存 → 確定（失敗なら取消） → 出来事`。接続口ごと（文章、絵、音、声、映像、検査）に同じ流れ。
2. **偽の部品**：6つの接続口と置き場について、決まった答えを返すもの。遅延と失敗を指定できる。通常の試験と `/lab` は、これで動く。
3. **文章の部品**：
   - 標準：OpenAI互換の窓口（接続先、鍵、モデル名は設定）。流しながら返す。使った量から原価を出す。
   - 上位：OpenRouter。モデルは派遣元のデータ（Agency）から。
   - 原価の表は `content/prices.json`（提供元とモデルごとの、入力・出力・キャッシュの単価）。
4. **置き場の部品**：ディスク。鍵（パス）は推測できない形にする。内容の指紋（sha256）を返す。
5. **待ち行列**：PostgreSQL の表。取り出しは `FOR UPDATE SKIP LOCKED`。再試行（間隔を空けて3回まで）、期限、同時実行の上限（接続口ごと）。落ちても、続きから再開する。
6. **停止スイッチ**：生成の全体、接続口ごと。止まっているとき、命令は `stopped` で断る。
7. **本物を呼ぶ操作**：`corepack pnpm --filter @aurora/server run live:text`。鍵がなければ、名前だけ挙げて止まる。1回の呼び出しで、原価と所要時間を出す。**この票の中では実行しない。**

## やらないこと

- 絵・音・声の本物の部品（第2波）。
- 段取り（T-012）。ここは、1回の呼び出しを安全に通すところまで。

## 出来上がりの条件

- 外部サービスが失敗したとき、エネルギーが全部戻る。
- 同じ冪等キーの呼び出しは、外部サービスを1回しか呼ばず、支払いも1回。
- 上限を超える呼び出しは、外部サービスを呼ぶ前に断る。
- 途中でプロセスが落ちた仕事が、再開して1回だけ完了する（試験で落とす）。
- 記録に、指示の全文・会話の全文・鍵が出ない。
- `apps/server/src/gateway` と `providers` の外から、外部への通信が出ていない（lint か試験で確かめる）。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
