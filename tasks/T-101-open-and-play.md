---
id: T-101
title: できたものを開いて、その場で遊ぶ（ゲームとアプリは動き、文書は読める）
model: opus
wave: 7
status: in_progress
deps: [T-099]
owns: [packages/contracts/src/staff.ts, packages/contracts/src/staff.test.ts, apps/server/src/staff/index.ts, apps/server/src/staff/records.ts, apps/server/src/staff/files.ts, apps/server/src/staff/files.test.ts, apps/server/src/staff/local-model.ts, apps/server/src/staff/staff.test.ts, apps/server/src/staff/talk.test.ts, apps/server/src/staff/README.md, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/local-preview.ts, apps/server/src/projects/story-startup.test.ts, apps/web/src/features/world/**, apps/web/src/app/AppRoutes.tsx, apps/web/src/app/AppRoutes.test.tsx, apps/web/src/app/LabIndex.tsx, apps/web/vite.config.ts, docs/07-architecture.md, docs/setup/local.md]
---

## 目的

**利用者がスマホでできるようになること：** 社員に「指で遊べる小さなゲームを作って」と頼み、できたら開いて、その場で遊ぶ。「もっと速くして」と頼むと、同じゲームが直っている。文書なら読める。できたものは端末に保存できる。

いまは、社員が働いて報告するところまでしか届いておらず、できたものを開けない。この票で、中心の輪（[01](../docs/01-product.md)の5「社員に話す → 社員が動く → 本物ができる → 使う」）が、はじめてつながる。

進める方針（01の0）：1（何を作るかは自由）、3（文章の作品に寄せない。そのものの名前で呼ぶ）、6（AIが書いたコードを動かすときの隔離）、7（利用者がスマホでできることで測る）。

## 読むもの

- AGENTS.md、[docs/01-product.md](../docs/01-product.md) の0・5・6、[docs/08-quality-bar.md](../docs/08-quality-bar.md) の1・2・7、[docs/07-architecture.md](../docs/07-architecture.md) の8・9、T-098・T-099 の報告。
- `apps/server/src/staff/README.md`、`apps/web/src/features/world/`（`Harbour.tsx`・`Panels.tsx` の `Reader`・`Talk.tsx`・`server.ts`）。

## 決まっていること

### 開く画面（アカウントの港）

- 作品を開くと、社員の報告の文ではなく、できたものがそのまま出る。動くもの（`.html`）があれば、それを動かす。なければ文書（`.md`・`.txt` など）を読める形で出す。ほかのファイルは一覧から開ける。
- 話す画面の報告からも、1回押せば開ける。
- スマホでは画面いっぱい。1画面に収める。出す操作は、閉じる、社員に直してもらう（話す画面へ）、ほかのファイル、端末に保存、街に出す。主ボタンは1つ。
- 社員が作業している間は、いまの版を開けて、作業中と分かる。終わったら新しい版になる。
- 呼び方は、そのものの名前（ゲーム、アプリ、文書）。見分けられないものは、ファイルの名前で呼ぶ。

### 動かす枠（AIが書いたコードの隔離）

- サーバーではコードを動かさない。画面の中の、隔離した枠だけで動かす。
- 枠の中のコードは、本体のログイン、データ、画面に触れない。枠に `allow-same-origin` を与えない。枠に入れずに直接開いても同じ隔離になるよう、配る側の応答でも守る。
- 外との通信はなし（送信、外の部品・画像の読み込み、外のページへの移動）。中で使う画像と音は、ファイルの中に書いたものだけ。あとで広げるときは、オーナーに聞く。
- 隔離した枠では `localStorage` に触るとエラーになる。それでゲームが止まらないようにする。
- 開けるのは本人だけ。
- 手元のPCと、スマホ（`dev:lan`）の両方で、今のポートのまま動く。配る場所（オリジン）は1か所で替えられる形にする。作品用の別ドメインから配るのは、公開（T-105）と本番の配置（T-111）のとき。

### 模擬の社員と、例

- 模擬の社員は、頼みに「ゲーム」「アプリ」「ページ」などがあれば、指で遊べる小さなゲームを1つの HTML で作る。続きの頼みでは、同じファイルを直す（いまは、頼むたびに新しい文書を作る）。文書の頼みは今までどおり。
- 話す画面の例（入力欄の例、たたき台）を、文書ばかりにしない。ゲーム、アプリ、日々の用事を混ぜる。

## やること

1. 本人だけが読める、ファイルの中身の経路と、隔離して動かすための配り方。
2. 開く画面と、話す画面・作品帳からのつなぎ。端末への保存。
3. 模擬の社員と、例。
4. 試しの部屋：サーバーなしで、開く画面（ゲーム、文書、ファイルが複数、作業中）を見られる。
5. 試験：本人以外は読めない。パスの決まり。隔離の応答と枠の属性。何を先に開くか。模擬の社員がゲームを作り、続きの頼みで直す。
6. ブラウザで確かめる（スマホ幅 375×812 と PC幅、`AURORA_LOCAL_STORY=1`、外部のAIなし）：
   - 頼む → 開いて遊ぶ → 直してもらう → 開くと変わっている。
   - 枠の中のコードから、Cookie、親の画面、`/api/view`、外のURLに届かないこと。
7. 文書（07の8と9、local.md、README）。

## やらないこと

- URLで人に見せる（T-105）。絵（T-109）。メモと予定（T-102）。街の動き（T-100）。
- 社員が自分で動かして確かめ、エラーを直すこと（T-103）。
- 利用者が手で直す編集。版を戻す画面。
- 社員への指示（`persona.ts`）と出力の上限（`request.ts`）、`live-agent.ts`。並行する T-118 が変える。
- 内容の審査や制限。実AIの呼び出し。
- 上の「できるようになること」に要らない磨き。気づいたことは「見つけたこと」に書く。

## 出来上がりの条件

- ローカルの試用で、上の「利用者がスマホでできるようになること」が、スマホ幅で最初から最後まで通る。
- 隔離の4つ（Cookie、親の画面、本体のAPI、外のURL）に届かないことを、ブラウザで確かめてある。
- 上の「試験」がある。`gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

（作業した人が書く）
