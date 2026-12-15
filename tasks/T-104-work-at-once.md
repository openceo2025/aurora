---
id: T-104
title: 社員がそれぞれ、同時に働く
model: opus
wave: 8
status: in_progress
deps: [T-122]
owns: [apps/server/src/projects/story-runtime.ts, apps/server/src/projects/index.ts, apps/server/src/projects/work-at-once.test.ts, apps/server/src/projects/README.md, apps/server/src/gateway/**, apps/server/src/jobs/**, apps/server/src/staff/**, packages/contracts/src/staff.ts, apps/web/src/features/world/**, apps/web/src/lab/**, apps/web/src/app/LabIndex.tsx, docs/07-architecture.md]
---

## 目的

**利用者がスマホでできるようになること：** 1人の社員にゲームを、もう1人の社員にアプリを頼むと、2人が同時に働く。片方の返事を待っているあいだも、もう片方の仕事は止まらずに進む。いま誰が何を進めているかが、1画面で分かる。

段2「同時に働く」の最初の票。T-121 の報告と段1の確かめで、次のことが分かっている。

- 社員ごとに進められる頼みは1つで、会社（社員）が違えば、データの上では同時に進められる（`staff_runs_working` の部分一意の索引、`staff.ask` の `busy`）。
- ところが、仕事を進めるワーカーは1本の繰り返しだけ（`story-runtime.ts` の `setInterval`）。1回の中で、生成の関門の `workOne` が、実AIの返事が来るまで待ってから、港・社員・市場を進める。実AIの返事は1回に10〜60秒かかるので、その間、ほかの社員の道具の実行も、ほかの利用者の頼みも止まる。
- 生成の関門の待ち行列は、もともと種類ごとの同時の数（`defaultConcurrency`、文章は4）を持っている。使われていないだけ。
- 試しの枠（`try_page`）は、話す画面に出していない頼みの分も、画面の中の見えない枠で動く（`HiddenTrials`）。同時に2つの頼みがあっても、画面側は動く。

## 読むもの

- AGENTS.md、[docs/09-plan.md](../docs/09-plan.md) の段2、`tasks/T-121-live-trial.md` の「見つけたこと」、`tasks/T-122-playable-first-time.md`。
- `apps/server/src/projects/story-runtime.ts`（ワーカーの繰り返し）、`apps/server/src/projects/index.ts` の `workOne`。
- `apps/server/src/gateway/index.ts`（`workOne`、`work`、`concurrency`）、`apps/server/src/jobs/queue.ts`（`claim`、`beginCall`、`holdBudget`）。
- `apps/server/src/staff/README.md`、`apps/server/src/staff/index.ts`（`advance`、`workOne`）、`commands.ts`（`staff.ask` の `busy`）。
- `apps/server/src/db/pglite.ts`（試用の埋め込みDB。トランザクションが重なったときの動き）。
- `packages/contracts/src/staff.ts`（`StaffRunView`、`StaffView`、命令の失敗の符号）。
- `apps/web/src/features/world/Harbour.tsx`（街の HUD、`busyWork`）、`Talk.tsx`、`talk.ts`（頼みの様子の言葉）、`Trial.tsx`（`HiddenTrials`）。
- [docs/07-architecture.md](../docs/07-architecture.md) の8（社員）。[docs/08-quality-bar.md](../docs/08-quality-bar.md) の2（1画面に収める）。

## 決まっていること

### ワーカーが、返事を待つあいだも止まらない（`story-runtime.ts`）

- 生成の関門の仕事（実AIの呼び出し）は、繰り返しの外で、同時にいくつも走らせる。同時の数は、関門の待ち行列の種類ごとの上限（文章は4）。空きがあれば、次の仕事を取る。
- 港・社員・市場・作品の手（道具の実行、返事の記録、終わり）は、呼び出しの終わりを待たずに、毎回進める。
- 閉じるときは、走っている呼び出しと手を全部待ってから閉じる（いまの `onClose` と同じ約束）。
- 呼び出しの冪等キー、借りる期間（lease）、原価の上限、1日の上限（`holdBudget`）、止めた頼みを送らない（`canRun`）は、今のまま。同時に走っても、1日の上限を超えて出さない（`holdBudget` は、進行中の見込みも数えている）。
- 試用の埋め込みDB（PGlite）でも、本番の PostgreSQL でも同じに動く。

### 同時の数の上限

- 社員1人につき、進めている頼みは1つ（今のまま）。
- 利用者1人が同時に進められる頼みは、3つまで（`staffRunLimit`）。4つ目を頼むと断り、画面は「いまは3人まで同時に働けます。だれかの仕事が終わってから頼んでください。」のように、だれが何をしているかが分かる形で伝える。
- 1人の利用者が、関門の同時の枠を全部使わないよう、同じ利用者の呼び出しが走っているあいだは、ほかの利用者の待っている呼び出しを先に取る（取る順の工夫で足りる。新しい枠の仕組みは作らない）。

### 型の変更（この票で許可）

- `staff.ask` の断りの理由に、同時の数の上限に当たったことを表すものを足してよい（`busy` は「この社員がほかの作品を進めている」のまま残す）。
- 進んでいる仕事の一覧は、今の `StaffView` の `runs` と `works` から作れるなら、型を足さない。

### 進んでいる仕事の一覧（画面）

- 街の画面（`Harbour.tsx`）に、いま働いている社員の数を出す。押すと開く層で、社員ごとに「名前・作品の題・いまの様子（`talk.ts` の言葉。たとえば「動かして確かめています」）」を並べ、押すとその社員と話す画面が開く。働いている社員がいなければ出さない。
- 下へ積まない。1画面に収める（08の2）。主ボタンは増やさない。
- 試しの部屋（`/lab`）で、サーバーなしで、2人・3人が同時に働いている様子と、上限に当たった断りを見られるようにする。

## やること

1. ワーカーの繰り返しを分ける（`story-runtime.ts`）。関門の呼び出しを、上限まで並べて走らせ、ほかの手は毎回進める。
2. 取る順（`queue.ts` の `claim`）：同じ利用者の呼び出しが走っていたら、ほかの利用者の待っている仕事を先に。
3. 利用者ごとの同時の数の上限（`staff/commands.ts`）と、その断りの理由（型）。
4. 画面：街の HUD の「働いている社員」と、押すと開く一覧。断りの言葉。試しの部屋。
5. 試験（オフライン。外部のAIとブラウザを使わない）：
   - 遅い偽のモデル（返事を手で返すまで待つ）で、社員Aの呼び出しを止めたまま、社員Bの頼みが呼び出し・道具の実行・報告まで進む。
   - 2つの呼び出しが同時に走る。上限（文章4）を超えては走らない。
   - 1日の上限：同時に走っても、見込みを合わせて上限を超える呼び出しは出さない。
   - 同じ利用者の頼みが走っているとき、ほかの利用者の待っている呼び出しが先に取られる。
   - 4つ目の頼みは断られ、3つまでは受ける。終わった頼みは数えない。
   - 閉じるとき、走っている呼び出しを待ってから閉じる。
   - 画面：働いている社員の数と一覧、押すとその社員の話す画面、断りの言葉。
6. 文書：`docs/07-architecture.md` の8、`apps/server/src/staff/README.md`、`apps/server/src/projects/README.md`。

## やらないこと

- 実AIの呼び出し。段2の終わりの確かめで、オーナーの了承のもと `try:live` で通す。
- 街で社員が机に向かう・歩くといった動き（T-100）。
- 1人の社員が、いくつもの頼みを同時に進めること（社員ごとに1つのまま）。
- 別のモデルの社員を雇うこと（T-107）。
- 安全のための確かめ・内容の審査（01の0の5）。

## 出来上がりの条件

- 社員Aの実AIの返事を待っているあいだも、社員Bの仕事が進む（遅い偽のモデルの試験で示す）。
- 同時に走る呼び出しは、関門の上限を超えない。1日の上限も超えない。
- 利用者1人が同時に進められる頼みは3つまでで、4つ目は理由が分かる形で断られる。
- 街の画面で、いま働いている社員と、その仕事と様子が、1画面の中で分かる。
- 段1の確かめで使う `try:live`（頼む→遊ぶ→直してもらう）が、前と同じに通る。
- `gate` が通る。

## 報告

（作業した人が書く）
