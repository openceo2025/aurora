---
id: T-012
title: 作品づくりの流れ（段取り）と、見本の品目2つ
model: opus
wave: 1
status: done
deps: [T-004, T-005]
owns: [apps/server/src/gateway/index.ts, apps/server/src/ledger/index.ts, apps/server/src/ledger/records.ts, packages/core/src/index.ts, apps/server/src/projects/**, packages/core/src/recipes/**, apps/server/migrations/0050_projects.sql, content/recipes/quiz.json, content/recipes/illust.json, content/recipes/prompts/quiz/**, content/recipes/prompts/illust/**, docs/recipes.md]
---

## 目的

品目のデータ（段の並び）を読んで、構想から完成までを進める仕組みを作る。段ごとに出来事を出し、途中で落ちても続きから再開する。以後の品目は、データと指示文を足すだけで作れるようにする。

## 読むもの

- [docs/05-catalogue.md](../docs/05-catalogue.md)（6）
- [docs/07-architecture.md](../docs/07-architecture.md)（6、8）
- [docs/01-product.md](../docs/01-product.md)（6の1と9）
- `packages/contracts/src/catalogue.ts`（Recipe）、`events.ts`、`commands.ts`、`world.ts`（ProjectView、WorkView）

## やること

1. **段取りの計算（core、純粋）**：品目と現在の状態から、次に動かせる段を出す。並べて動かす段、数だけ繰り返す段（fanOut）、分かれ道の質問の位置。
2. **進める（server）**：`project.start` を受けて、値段を確かめ、仕事を作り、段を待ち行列に積む。各段は関門（T-004）を通して外部サービスを呼ぶ。
   - 段の始まり・途中・終わりで、`step.*` と `agent.activity` を出す。途中経過の本物（下書き、ラフ）を preview に載せる。
   - 段は冪等。同じ段が2回動いても、部品は1つ、支払いは1回。
   - 3回失敗したら止め、エネルギーを戻し、`project.failed` を出す。
3. **分かれ道の質問**：品目に書いてあれば、1回だけ `question.asked` を出して待つ。答えか期限で進む。期限は、最初の5分の間は20秒、それ以外は30分。
4. **組み立てと検査**：部品をまとめて作品にする。公開前の検査の口を通す（中身は第3波）。`work.completed` を出す。
5. **「おまかせ」**：品目を省いた `project.start` は、持っている力と直近の評から、つくり手が1つ選ぶ（選び方は core、純粋）。
6. **見本の品目2つ**：
   - `quiz`（診断）：構想 → ページを書く（1ファイルのHTML。外部通信なし、外部の部品なし）→ 検査。
   - `illust`（イラスト）：構想 → 絵を作る → 検査。
   - 指示文は `content/recipes/prompts/` に置く。
7. **ページの検査**：外部への通信、外部の部品の読み込み、フォームの送信先、を機械で調べて落とす。
8. `docs/recipes.md`：品目の足し方。DeepSeekが読んで、品目を1つ足せる詳しさ。見本2つを例にする。

## やらないこと

- 残りの13品目（第2波、第3波）。
- 街への発表と売れ行き（第3波）。`work.release` は、状態を変えて出来事を出すところまで。

## 出来上がりの条件

- 偽の部品で、`quiz` と `illust` が、命令から `work.completed` まで通る。
- 段の途中でプロセスを落として再開しても、作品は1つ、支払いは1回。
- 失敗が3回続くと、エネルギーが全部戻る。
- 質問は1作品に1回を超えない。期限が来ると、おすすめで進む。
- 外部と通信するページ、外部の部品を読むページが、検査で落ちる。
- 品目を1つ足すのに、コードを変えずに済む（試験用の品目をデータだけで足して確かめる）。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

- 変更箇所は `packages/core/src/recipes/`、`apps/server/src/projects/`、移行ファイル `0050_projects.sql`、診断とイラストの品目・指示文、`docs/recipes.md`。サーバーで台帳と完成の出来事を同じトランザクションに入れる口と、終了した作品の新しい生成を止める口を既存の台帳・関門に追加した。
- 品目の依存順と並列、構想の配列からの段の展開、おまかせ、質問の答えと期限、途中の部品、作品の完成と発表状態を実装した。価格は開始時に全体を予約し、完成時に1回確定する。段ごとの実費は関門が記録する。失敗が確定した段は最大3回試し、結果不明の送信や検査の否認は反復せず終了する。
- `corepack pnpm run gate` と追加した10件の試験が通った。偽の接続口で2品目を命令から完成まで通した。子プロセスを絵の保存後に強制終了し、保存済みの絵から復帰して作品・完成イベント・支払いが1件ずつになることを確認した。期限・権限・返却、外部を読むページの拒否、データだけで読み物を追加できることも確認した。
- 置いた仮定。初回5分の判定は呼び出し側から渡す。通常の質問は30分、初回は20秒。診断ページはスクリプト無しで `details` を使う。会場IDは `quiz` が `arcade`、`illust` が `gallery`。見本の表示目安は75秒と85秒の設定値で、利用者の実測値ではない。
- HTMLをブラウザーに近い構造として検査するため、サーバーへ `parse5` 8.1.1（MIT）を直接依存として追加した。既存のサーバーの部品にHTMLパーサーはなく、文字列照合ではタグや属性を安全に判定できない。ロックファイルに既存の版を使用した。
- 残ったこと。価格と会場の実データは T-013。ログイン、実運用のワーカー起動、作品の公開URLと媒体配信は後続の仕事。共通の型は変えていない。外に出る操作はなし。
