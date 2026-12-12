---
id: T-101
title: できたものを開いて、その場で遊ぶ（ゲームとアプリは動き、文書は読める）
model: opus
wave: 7
status: done
deps: [T-099]
owns: [packages/contracts/src/staff.ts, packages/contracts/src/staff.test.ts, apps/server/src/staff/index.ts, apps/server/src/staff/records.ts, apps/server/src/staff/files.ts, apps/server/src/staff/files.test.ts, apps/server/src/staff/local-model.ts, apps/server/src/staff/staff.test.ts, apps/server/src/staff/talk.test.ts, apps/server/src/staff/README.md, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/local-preview.ts, apps/server/src/projects/story-startup.test.ts, apps/web/src/features/world/**, apps/web/src/net/**, apps/web/src/features/entry/api.ts, apps/web/src/app/AppRoutes.tsx, apps/web/src/app/AppRoutes.test.tsx, apps/web/src/app/LabIndex.tsx, apps/web/vite.config.ts, docs/07-architecture.md, docs/setup/local.md]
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

作業：Claude Opus 5.5（2026-12-12）。

### 変えたファイル

- 型（`packages/contracts/src/staff.ts`）：ファイルの種類（`staffFileKind`：page・document・other）と、枠の属性（`staffPageSandbox`）。画面とサーバーで同じものを使う。
- サーバー：
  - `staff/files.ts`（新しい）：ファイルの中身の経路、ページを隔離して動かす経路（`registerStaffFiles`）、応答の決まり（`pageIsolation`）、外枠と補い（`isolatedPage`）。
  - `staff/records.ts`：`readFile` で版を指定できる。`staff/index.ts`：公開。`projects/story-runtime.ts`：社員をつなぐときに経路も足す。
  - `staff/local-model.ts`：「ゲーム・アプリ・ページ・サイト」の頼みで、指で遊べるゲーム「星ひろい」を作る。続きの頼みは同じファイルを直す。
- 画面（`apps/web/src/features/world/`）：
  - `Open.tsx`・`open.ts`・`open.css`・`Document.tsx`（新しい）：開く画面、先に開くものと呼び方、文書の読める形。依存は足していない。
  - `OpenLab.tsx`（新しい）：試しの部屋 `/lab/open`（`app/AppRoutes.tsx`・`LabIndex.tsx`）。
  - `Talk.tsx`・`talk.ts`・`talk.css`・`TalkLab.tsx`：報告から開く、作業中にいまの版を開く、例とたたき台にゲーム・アプリ・日々の用事。
  - `Harbour.tsx`・`Panels.tsx`・`server.ts`：アカウントの港は開く画面、端末の港は今までどおりの読む画面。
- 試験：`contracts` の `staff.test.ts`、サーバーの `staff/files.test.ts`（新しい）・`staff/staff.test.ts`・`projects/story-startup.test.ts`、画面の `Open.test.tsx`（新しい）・`Talk.test.tsx`・`server.test.ts`・`AppRoutes.test.tsx`。
- 文書：`docs/07-architecture.md`（8・9、経路の表）、`docs/setup/local.md`、`apps/server/src/staff/README.md`。
- `apps/web/vite.config.ts` は変えていない（いまの `/api` の中継で足りた）。

### 確かめた結果

- `corepack pnpm run gate`：通った（型 172・core 53・content 16・画面 191・サーバー 258（3は飛ばす）、データ、ビルド、空白）。
- ブラウザの通し（本物の Chrome を Playwright で操作。`AURORA_LOCAL_STORY=1`、外部のAIなし）。スマホ幅 375×812 と PC幅 1366×850 の両方で通った：
  - ゲームを頼む → 「ゲームを開く」→ 遊ぶ（星を受けて点が入り、3つ落とすと終わる）→「もっと速くして」→ 作業中は前の版のまま遊べて、作業中と出る → 新しい版に替わり、星の速さが1から1.6になっている → 端末に保存（中身はそのまま）→ 文書を頼んで読む → 街に出して220コイン。
  - 画面のはみ出しとコンソールのエラーはなし。
- 隔離（届こうとするコードを書いた HTML を社員のファイルとして置き、アプリの中と、URLを直接開いたときの両方で動かした）：
  - Cookie：読めない（SecurityError）。
  - 親の画面：触れない（SecurityError）。
  - 本体のAPI：`/api/view` と `/api/command` は、送る前に止まる。
  - 外のURL：画像・部品・枠・fetch・beacon・WebSocket・EventSource・新しい窓・リンク・フォーム・自分や最上位の移動を試し、自分で立てた受け口に届いたものは0件。同じ HTML を隔離なしで開くと全部届いたので、調べ方は効いている。
  - `localStorage` に触っても止まらない。入力欄の送信処理と `#` のリンクも動く。
- T-118 の実AIが作ったゲーム「星つみ」のファイルを読むだけで借り、同じ枠で動かした。始めて操作でき、星が落ち、残り時間が減り、エラーはなかった。
- 見つけて直した不具合：ページのコードが枠の大きさの決まる前に動き、幅0で始まることがあった（5回中3回）。大きさが決まってから中身を入れる形にし、12回中12回、正しい大きさで始まった。
- 確かめていないこと：実機のスマホ、iPhone の Safari（この PC に WebKit がない）、`dev:lan` での実際のつながり。

### 残ったこと

- なし（「出来上がりの条件」は満たした）。

### 置いた仮定

- 主ボタンは「<社員>に直してもらう」。街に出す・保存・ほかのファイルは、脇の操作にした。
- 作業中は、開いたときの版を、終わるまで替えない（遊んでいる途中で画面が変わらないように）。
- 呼び方は、題、頼み、ファイルの名前の順に「ゲーム・アプリ・ページ」を探す。
- 枠の中のフォームと、`alert` などの小窓は許した（外へは送れず、ToDo や計算のアプリで使うため）。
- 配る場所は、いまは本体と同じ。替えるところは、画面の `pagesOrigin`（`open.ts`）と、応答の `frame-ancestors`（`files.ts`）。別の場所には本体のログインが届かないので、T-105・T-111 では、開くための短い許しが要る。

### 見つけたこと

- **枠の中の保存は、閉じると消える。** ゲームの最高点だけでなく、家計簿や ToDo のようなアプリの中身も残らない。「アプリを作ってもらって使い続ける」には、作品ごとの保存場所（枠から本体へ預ける口）が要る。いまの計画（09）には、それを作る票がない（T-103 か T-110 に入れるか、別の票が要る）。
- 動くのは1つの HTML ファイルだけ。社員が `style.css` や `game.js` に分けると、その部分は読み込まれない。大きな作品を作るときに要る。
- WebRTC だけは、応答の決まりでは止められず、部品を外して防いでいる。いまは自分の作品だけを開くので足りるが、他人の作品を開く T-105 では、別の手も考える。
- Claude のデスクトップアプリの中のブラウザは、隔離した枠から手元のサーバーへの読み込みを自分で止めるので、枠が真っ白になる。確かめは Chrome で行う（local.md に書いた）。

### 外に出る操作

- なし。実AIは呼んでいない。外のURLへの確かめは、自分のPCの中に立てた受け口だけを使った。

### 検査で戻したこと（2026-12-12、取りまとめ役）

取り込んだ main を、スマホと同じ条件で通した（本物の Chrome、375×812、指の入力、`http://` でPCの中ではないアドレス）。頼む、開いて遊ぶ、「もっと速くして」で直る、は通った。隔離の4つと、T-118 の「星つみ」を終わりまで遊ぶことも確かめた。次の2つは、利用者がスマホで遊ぶのを妨げるので、直す。

1. **スマホからは、港に入れない。** `dev:lan` のアドレス（`http://<PCのアドレス>:5273`）で開くと、最初の「この名前で始める」で `crypto.randomUUID is not a function` と出て、先へ進めない。`crypto.randomUUID` は、https か自分のPCの中でしか使えない。使っているのは `apps/web/src/net/commands.ts` と `apps/web/src/features/entry/api.ts`。港の番号を作る `newWorkId`（`features/world/game.ts`）は、この理由で別の作り方をしている。番号の作り方を1つにまとめて、どこからもそれを使う。
2. **遊んでいる途中で、前のページに戻ってしまう。** ゲームの始まりや終わりの画面を指で横に滑らせると、ブラウザの「戻る」が働き、Aurora ごと閉じる。枠のページ（`files.ts` の `isolatedPage`）の `html` に `overscroll-behavior: none` を足すと止まる。中の枠や本体に足すだけでは止まらない。

どちらも、再現する試験を付ける。直したあと、スマホと同じ条件で「はじめから」から通し、始まりの画面と終わりの画面を横と下に滑らせても、とどまることを確かめる。PCだけで同じ条件にするには、Chrome を `--host-resolver-rules="MAP 192.168.50.50 127.0.0.1"` で起こし、`http://192.168.50.50:5273/home` を開く。

直さずに、T-105（他人の作品を開く）の前に考えること：枠の中に枠を作ると、外したはずの WebRTC の部品がまた使える。隔離した枠から、中身のない接続だけが1件、外の受け口に届いた。

### 戻された2点を直した報告（Claude Opus 5.5、2026-12-12）

変えたもの：

- 1：番号の作り方を `apps/web/src/net/id.ts` の `newId` の1つにまとめ（`game.ts` の `newWorkId` を移した）、命令（`net/commands.ts`）、同意（`features/entry/api.ts`）、作品と頼み（`Panels.tsx`・`server.ts`・`Talk.tsx`・`TalkLab.tsx`）で使う。画面に `crypto.randomUUID` を呼ぶところは残っていない。
- 2：外枠のページ（`files.ts` の `isolatedPage`）の `html` に `overscroll-behavior: none`。
- 試験：`net/id.test.ts`（新しい。`crypto.randomUUID` がない所で、番号・命令・同意。直す前は、命令と同意が `crypto.randomUUID is not a function` で落ちた）。`staff/files.test.ts`（外枠の決まり）。
- 文書：`apps/web/src/net/README.md`、`apps/server/src/staff/README.md`。

確かめた結果：

- `corepack pnpm run gate`：通った（型 172・core 53・content 16・画面 194・サーバー 260（3は飛ばす）、データ、ビルド、空白）。
- スマホと同じ条件（本物の Chrome 158、375×812、指の入力、`http://192.168.50.50:5273/home`、`dev:lan`、模擬の社員、外部のAIなし）。`crypto.randomUUID` がないことを確かめてから通した。
  - 記録が空の「はじめから」→ 名前 → 相棒 → 会社 → ゲームを頼む → 開く → 遊んで終わる →「もっと速くして」→ 速くなったゲームで遊ぶ → 端末に保存、まで通った。コンソールのエラーなし。
  - 始まりの画面と終わりの画面を、右・左・下・上に滑らせても、とどまる。直す前は、同じ滑らせ方で、始まりの画面から前のページ（`/lab`）へ戻った。
  - 滑らせる距離が短いと、PCの Chrome では「戻る」が働かず、直す前でもとどまって見える（画面の外まで長く滑らせて確かめる）。
- 「はじめから」の通しは2回行った。1回目は、滑らせる確かめまで済んだあと、直したゲームで遊ぶところで、付けていた115秒の上限に当たり、Chrome の「Page crashed」も出た。2回目と、「続きから」の5回は、どれも50秒以内で最後まで通った。1回目が上限で切れただけか、ほかの理由かは、分かっていない。
- 実機のスマホと iPhone の Safari では、確かめていない。

外に出る操作：なし。
