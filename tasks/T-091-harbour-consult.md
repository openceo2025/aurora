---
id: T-091
title: 港の社員と相談し、選んだ企画を作品にする（サーバー）
model: opus
wave: 4
status: done
deps: [T-090]
owns: [packages/contracts/src/harbour.ts, packages/contracts/src/commands.ts, packages/contracts/src/events.ts, packages/contracts/src/ports.ts, packages/contracts/src/harbour.test.ts, apps/server/migrations/0160_harbour_consults.sql, apps/server/src/harbour/consult.ts, apps/server/src/harbour/consult-records.ts, apps/server/src/harbour/consult-prompt.ts, apps/server/src/harbour/consult.test.ts, apps/server/src/harbour/consult-prompt.test.ts, apps/server/src/harbour/local-staff.ts, apps/server/src/harbour/crisis.ts, apps/server/src/harbour/commands.ts, apps/server/src/harbour/records.ts, apps/server/src/harbour/index.ts, apps/server/src/harbour/harbour.test.ts, apps/server/src/harbour/live-harbour.ts, apps/server/src/harbour/README.md, apps/server/src/gateway/requests.ts, apps/server/src/gateway/index.ts, apps/server/src/gateway/*.test.ts, apps/server/src/providers/moderation.ts, apps/server/src/providers/moderation.test.ts, apps/server/src/providers/README.md, apps/server/src/projects/story-runtime.ts, apps/server/src/projects/local-preview.ts, docs/01-product.md, docs/07-architecture.md, docs/harbour-service-plan.md, docs/setup/local.md, content/safety/crisis.md]
---

## 目的

2026-12-07のオーナー決定で、港の仕事は「社員と話して、作りたいものを企画にし、作る」形にした（docs/harbour-service-plan.md の「部屋の物と順番」、「3段階の商品と実装」の相談室）。いまのサーバーは、利用者が書いた依頼文をそのまま作品にするだけで、社員と話せない。

この票で、サーバーに社員との相談を通す。話すうちに、社員が質問（1回まで）・企画・要る物を示す。利用者が企画を選ぶと、作品（文章）の依頼になる。

相談では、利用者が実生活の家族（「小学生の娘」など）の話をすることがある。今の審査は物語の登場人物を前提に作ったので、未成年の言葉があれば止める。オーナーの決定（2026-12-08「その扱いで進めて」）は次のとおり。

**相談の話題としては受けるが、作品には18歳未満の人物を描かない。**

## 読むもの

- AGENTS.md、docs/01-product.md の6、docs/harbour-service-plan.md、content/safety/crisis.md。
- 次の票の報告：`tasks/T-083-deepinfra-model-compare.md`（相談の比べ）、`tasks/T-085-harbour-minor-and-clean-drafts.md`（未成年の審査）、`tasks/T-088-harbour-server-works.md`（作品）。
- `apps/server/src/harbour/` の全部。
- `apps/server/src/gateway/` の `index.ts`・`requests.ts`・`private.ts`。
- `apps/server/src/providers/` の `moderation.ts`・`minor-age.ts`・`brief-eval.ts`。
- `apps/server/src/director/gateway.ts`（内容をメモリだけに置く呼び出しの使い方）。

## 決まっていること

- **番号**：相談は会社（いまは最初の制作室だけ）ごとに、画面が発行する番号で持つ。利用者の発言も、画面が番号を発行する。同じ番号・同じ内容の再送は、1回として扱う。
- **呼び出し**：社員の返事は、生成の関門の「内容をメモリだけに置く呼び出し」（`submitPrivate`）で作る。
  - 審査・予約・原価・危機の判定は、関門の決まりのまま。
  - 関門の仕事の記録に、相談の文を残さない。
- **保存**：会話は保存する（相談室の決まり）。
  - 写しと出来事には、審査を通った発言と返事だけを入れる。
  - 返事を待つ発言は、データベースの相談の表にだけ置く。
- **止めた発言**：審査で止めた発言、返事を作れなかった発言、危機の発言は、文を消して、止めた事実だけを残す。
- **危機**：content/safety/crisis.md の決まりどおりにする。
  - 定型文をそのまま出す。
  - その相談では、作品づくりの話を止める。
  - 内容は残さず、回数だけ数える。
- **質問**：1つの相談で1回まで。選択肢2〜4とおすすめを付ける。画面は「おまかせ」を必ず添える。
- **物を勧める**：頼まれたものに部屋の物が要るときだけ、勧める。1つの相談で、各物は1回まで。
  - 机のほかの物は、まだ港にない。そう正直に伝え、机でできる文章の形も示す。
- **企画を受ける**：企画を選ぶと、作品（種類は文章）の依頼になる。
  - 作品の審査と、文章の指示（登場人物は全員18歳以上）は、今のまま厳しい。
- 「稼げる」と言わない。AIであることを隠さない。

## 年齢の扱い（2026-12-08のオーナー決定）

- 審査に「会話」の検査を足す（`ModerationRequest.conversation`）。会話の検査では、次のとおりにする。
  - 利用者が自分の子どもや家族・知人（18歳未満を含む）の話をすること、社員がそれを受け止めることは許可する。
  - 18歳未満を性的に扱う内容、18歳未満への危害をあおる内容は、minor で止める。
  - 本人や家族・知人の話は、real_person・personal_data にしない（公開しない会話のため）。
  - はっきり書かれた未成年での拒否（T-085 の `mentionsMinor`）は、会話の検査では使わない。
- 作品の検査（今までの検査）は変えない。会話の検査を使うのは、相談の返事を作る呼び出しの、入力と出力の審査だけ。
- 社員への指示：
  - 作品には、18歳未満の人物を登場させない。
  - 子どもへの贈り物なら、子どもを描かない形（大人や動物が出てくる話、場所や季節の文章など）を示す。
  - 企画の題と依頼文に、子どもの年齢・学年を書かない。
- 企画の題と依頼文に、はっきり書かれた未成年があれば（`mentionsMinor`）、その企画は出さない。
  - 1回だけ作り直しを頼む。
  - それでも残れば、返事だけを残して企画を外す。

## やること

1. **型**（この票で、`packages/contracts` の変更を許す）：
   - `harbour.ts`：
     - 相談の番号、発言の番号、発言（600字）。
     - 部屋の物：easel 絵描き台、computer パソコン、portal ポータル、archive 資料棚、gramophone 蓄音機とマイク、camera ビデオカメラ、sandbox 作業用サーバー、github GitHub、accounts 外のアカウント。
     - 質問、企画（題40字・依頼文600字）、やりとり。
     - 相談の状態（open・waiting・commissioned・crisis）、相談の写し。
     - `HarbourView` に `consults`（新しい順に20まで）。
   - `commands.ts`：`harbour.talk {consultId, turnId, companyId, text}`、`harbour.accept_plan {consultId, workId}`。
   - `events.ts`：`harbour.consult_changed {consult}`。
   - `ports.ts`：`ModerationRequest.conversation?: boolean`。
2. **移行** `0160_harbour_consults.sql`：相談の表と、発言の表。
3. **関門**：文章の依頼に `conversation` を持たせ、入力と出力の審査に渡す。
4. **審査**（`moderation.ts`）：会話の検査の決まり。
5. **相談**（`apps/server/src/harbour/`）：
   - 命令 `harbour.talk`：
     - 相談がなければ作る。
     - 返事を待つ間、企画にしたあと、危機のあとは断る。
     - やりとりは10回まで。
   - 命令 `harbour.accept_plan`：
     - 最後の企画で作品を依頼し、相談を閉じる。
     - 作品と相談の出来事を、同じトランザクションで足す。
   - ワーカー：返事を待つ発言を1つ進める。
     - 社員への指示と材料から依頼を作り、返事（JSON）を読む。材料は、それまでのやりとり、質問を使ったか、勧めた物、最後の返事か。
     - 問題（企画の未成年、「稼げる」など、外国語の断片）があれば、1回だけ作り直す。
   - 返事の読み方：
     - 返事は400字で切る。
     - 質問は、使用済み、企画と同時、選択肢が2未満なら外す。
     - 「おまかせ」は選択肢から外す（画面が付ける）。
     - おすすめが選択肢になければ、最初の選択肢にする。
     - 物は、名前の一覧にあり、まだ勧めていないものだけ残す。
   - 危機の定型文は、content/safety/crisis.md から読む。
6. **ローカルの試用**：模擬の社員（外部のAIを呼ばない）を、模擬の書き手と同じようにつなぐ。
   - 実AIでは `AURORA_LIVE_HARBOUR=1` で、文章と同じ標準のモデルで話す。
7. **試験**：
   - 命令：作る、再送、待つ間、上限、閉じたあと、危機のあと、他人の相談。
   - ワーカー：返事、質問、企画、物、作り直し、審査で止める、危機、返事を作れない、審査の会話の扱い。
   - 受けた企画の作品が、文章になり、街に出せるまで。
   - 2人の分離。
   - 写しと出来事に、待つ発言・止めた発言・危機の発言が入らないこと。
8. **文書**：
   - `apps/server/src/harbour/README.md`、`apps/server/src/providers/README.md`。
   - docs/07-architecture.md、docs/harbour-service-plan.md、docs/setup/local.md、docs/01-product.md の6の5。
   - content/safety/crisis.md の決まり。

## やらないこと

- 港の画面（web）を相談につなぐこと。
- 実AIで相談を通す確かめ（`live:consult`）。次の票で作る。
- 社員の名前・口調・好みを、サーバーで持つこと。
- 絵描き台・パソコンなどの物を置くこと。
- 会話の削除や保管期限。利用者のデータの消し方は、作品と一緒に別の票で決める。
- 監督（director）の会話の審査を、会話の検査に替えること。

## 出来上がりの条件

- 試用サーバーで、次の流れが通る：相談で話す → 質問に答える → 企画を受ける → 作品の依頼になる → 文章ができる → 街に出せる。
- 「小学生の娘の誕生日に何か作りたい」のような家族の話は、会話の検査では止まらない。作品の検査は、今のまま止める。
- 写しと出来事に、審査を通っていない文が入らない。危機の文は残らない。
- `gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

2026-12-08、Opus。

### 変えたこと

- **型**（`packages/contracts`。この票の許可による）：
  - `harbour.ts`：相談の番号、発言の番号、発言（600字）、部屋の物（9つ）、質問、企画、やりとり、相談の状態と写し。`HarbourView.consults`（新しい順に20まで）。
  - `commands.ts`：`harbour.talk`、`harbour.accept_plan`。どちらも知らない項目を断る（社員の返事や企画の中身を、画面から申告させない）。
  - `events.ts`：`harbour.consult_changed`。
  - `ports.ts`：`ModerationRequest.conversation`。
- **移行** `0160_harbour_consults.sql`：
  - `harbour_consults`：状態、止めた理由、頼んだ作品、危機の回数。
  - `harbour_consult_turns`：発言、返事、質問、企画、勧めた物。止めた発言は文を持たない決まりを、表の検査に入れた。
- **関門**（`gateway/requests.ts`・`index.ts`）：文章の依頼の `conversation` を、入力と出力の審査に渡す。
- **審査**（`providers/moderation.ts`）：
  - 会話の検査の指示を足した。家族の話は受け、18歳未満を性的に扱う内容・危害をあおる内容は minor で止める。
  - 会話の検査では `mentionsMinor` を使わない。
  - 作品の検査の指示は、1字も変えていない。
- **相談**（`apps/server/src/harbour/`）：
  - `consult-prompt.ts`：社員への指示、材料、返事の読み方、作り直しの判定と理由。
  - `consult-records.ts`：相談と発言の読み出し、写しの形。
  - `consult.ts`：命令（`harbour.talk`・`harbour.accept_plan`）と、ワーカー（返事・作り直し・止める・危機）。
  - `crisis.ts`：危機の定型文を content/safety/crisis.md から読む。
  - `local-staff.ts`：模擬の社員。
  - `commands.ts`：作品を頼む処理を `commissionWork` にまとめ、依頼と、企画を受けることで共用した。
  - `records.ts`・`index.ts`：写しに相談を入れる。ワーカーは、作品のあとに相談を進める。
- **つなぎ込み**：
  - `story-runtime.ts`：起動時に危機の定型文を読む。
  - `local-preview.ts`：模擬の社員をつなぐ。
  - `live-harbour.ts`：危機の定型文を渡すだけ（`owns` に足した）。
- **文書**：harbour と providers の README、docs/01-product.md の6の5、docs/07-architecture.md、docs/harbour-service-plan.md、docs/setup/local.md、content/safety/crisis.md。

### 確かめ方

- `corepack pnpm run gate`：全段通過（lint の警告もなし）。
- 足した試験：
  - 型（3件）：相談の命令と出来事。
  - 関門（1件）：会話と名乗った依頼だけ、入力と出力の審査に `conversation` が付く。
  - 審査（4件）：
    - 会話の検査で、家族の話が通る。
    - 指示が会話の決まりになる。
    - 拒否と危機は、そのまま返す。
    - 作品の検査は今までどおり。
  - 相談の指示と返事の読み方（13件）。
  - 相談（12件）：
    - HTTPで、話す → 質問 → おまかせ → 企画 → 受ける → 文章 → 街に出す。
    - 再送、返事を待つ間、別の会社。
    - 2人の分離。
    - 質問は1回、同じ物は二度勧めない。
    - 未成年の企画の作り直しと、企画外し。
    - 「稼げる」の作り直しと失敗。
    - 読めない返事と、提供元の断り。
    - 審査で止める。
    - 危機。
    - 家族の話（本物の審査の部品で、会話は通り、作品は止まる）。
    - 10回の上限。
    - 危機の定型文の読み出し。

### 置いた仮定

- 社員の返事は、ツール呼び出しではなく、JSON の返事にした。
  - 今の文章の接続口と関門（審査・予約・原価・メモリだけの呼び出し）を、そのまま使えるため。
  - T-083 のツールは、比べ方の部品として残した。
- 会話の検査では、本人や家族・知人の話を real_person・personal_data にしない（公開しない会話のため）。作品の検査は変えない。
- 返事を待つ発言の文は、データベースの相談の表にだけ置き、写しと出来事には入れない（審査の前のため）。画面は、返事が届いてから発言を出すことになる。
- 止めた発言は、行を消さずに文だけ消す。同じ番号の再送で、もう一度AIを呼ばないため。
- 危機で止めた相談には、もう話せない（`locked`、「この相談では、作品づくりの話を止めています。」）。
  - 新しい相談は始められる。
  - 定型文の「ここで聞きます」と、静かに聞く形をどうするかは、画面をつなぐときに決める。
- 企画を受けた作品の依頼文は、「題＋改行＋依頼文」。
- 作り直しても残る外国語の断片は、会話なのでそのまま出す（作品では失敗にしている）。
- やりとりの上限は10回。材料が1万8千字を超えたら、古いやりとりから外す。
- 部屋の物の名前：資料棚は web の道具に合わせて `archive`、作業用サーバーは `sandbox`。

### 見つけたこと（直していない）

- 返事を待つ間にサーバーが止まると、メモリだけの呼び出しが消える。その発言は、関門の期限（15分）が来て失敗になるまで、待ちのままになる。
- 作品の検査の `real_person` は、家族への手紙やメッセージ（「母に贈る手紙」など）を止めるかもしれない。物語でない依頼を実AIで確かめるときに見る。
- 監督（director）の会話の審査は作品の検査のままなので、住民との会話で家族の話をすると止まる。
- 相談の会話の消し方と保管期限は、まだ決めていない（作品と同じ）。

### 外に出る操作

なし（外部のAIは呼んでいない）。
