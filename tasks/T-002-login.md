---
id: T-002
title: ログインと利用者（Google、同意、招待）
model: opus
wave: 1
status: done
deps: [T-001]
owns: [apps/server/src/auth/**, apps/server/src/users/**, apps/server/migrations/0010_users.sql, apps/web/src/features/entry/**, docs/setup/google-login.md, .env.example, apps/server/src/config.ts, apps/server/src/config.test.ts, apps/server/src/main.ts, apps/server/src/app.ts, apps/server/src/app.test.ts, apps/server/src/api/game.ts, apps/server/src/api/stream.ts, apps/server/src/gateway/boundaries.test.ts, apps/web/src/app/Door.tsx, apps/web/src/app/AppRoutes.tsx, apps/web/src/app/AppRoutes.test.tsx, apps/web/src/app/LabIndex.tsx]
---

## 目的

Googleだけで入れ、18歳以上の申告と同意を済ませた人だけが先へ進める。試用の間は、招待コードを持つ人だけが登録できる。

## 読むもの

- [docs/01-product.md](../docs/01-product.md)（6、7）
- [docs/06-economy.md](../docs/06-economy.md)（9）
- [docs/07-architecture.md](../docs/07-architecture.md)（4、5、9）
- `packages/contracts/src/commands.ts`、`world.ts`（ProfileView）

## やること

1. Googleログイン（認可コード＋PKCE、範囲は openid・email・profile だけ）。
2. セッション：サーバー側に保存。クッキーは HttpOnly、Secure、SameSite=Lax。ログアウト。
3. 招待コード：登録に必要。コードごとに使える回数。管理者（`ADMIN_EMAILS`）は不要。
4. 同意：`profile.accept`。18歳以上の申告と、規約・国外での処理への同意を、版つきで記録する。済むまで、ほかの命令は `not_accepted` で断る。
5. 表：users、sessions、invites、consents。
6. 画面：入口（Googleで入る）、招待コード、同意。文言は短く。処理される国の名前を、同意の画面に書く（国の一覧は設定から読む）。
7. オーナー向けの手順書 `docs/setup/google-login.md`：Google側で何を作り、どの値を `.env` のどの名前に入れるか。

## やらないこと

- メールとパスワードの登録。Google以外のログイン。
- 規約の本文（第3波）。同意の画面には、本文への仮のリンクを置く。

## 出来上がりの条件

- 偽のGoogle（試験用の部品）で、登録・再ログイン・ログアウトが通る。
- 招待コードなし、使い切ったコード、同意前の命令が、それぞれ正しい理由で断られる。
- state と PKCE の不一致、別の利用者のセッションの流用が断られる。
- 記録に、トークン、メールアドレス、クッキーの値が出ない（試験で確かめる）。
- 本物のGoogleは呼ばない。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告

### 変えたところ

- `apps/server/src/auth/` に Google の認可コード、state、PKCE（S256）、nonce の照合、初回の招待登録、ログアウトを追加した。Google アカウントは `sub` で照合し、メールは招待を省く管理者の判定にだけ使う。
- `0010_users.sql` と `apps/server/src/users/` に利用者・セッション・招待・同意の保存と `profile.accept` を追加した。招待の残り回数と利用者登録を同時に確定する。書き込みは本体と同じオリジンから受け付け、現在の条件への同意前は `not_accepted` で断る。
- `apps/web/src/features/entry/` に入口、招待、18歳以上の申告と同意、ログアウトを追加した。`/lab/entry` ではサーバーなしで同じ画面を試せる。
- `docs/setup/google-login.md` に Google 側の設定、環境変数、招待の発行を記載した。既存のサーバー・命令・画面への接続と、外向きHTTPを Google 専用の接続口に限る検査のため、票の対象を該当ファイルに広げた。依存と共通の型は追加・変更していない。

### 確かめたこと

- `corepack pnpm run gate` が通った。本物の PostgreSQL を別途起動する任意試験3件は通常どおり対象外だった。
- 偽の Google 応答を使った結合試験7件で、登録・再ログイン・ログアウト、招待なし・使い切り・残り1回の同時使用、同意前の拒否、state・PKCE・nonce・発行先・期限・別ブラウザーの値を混ぜたセッションの拒否、ログに認証情報やメールが出ないことを確かめた。開始済みの出来事の配信も、ログアウト後の再照合で閉じる。
- 画面の試験3件に加え、Playwright の Chrome で `/lab/entry` を 390×844、320×568、667×375 で通した。招待・申告・同意・ログアウトを操作し、各画面の主ボタンと内容が枠に収まることを確かめた。招待発行の道具は手元の一時DBで実行し、指紋と残り回数だけが保存されることを確かめた。

### 置いた仮定と残ったこと

- 認可の開始は10分、招待の途中は15分、セッションは7日間有効にした。セッションは2つのクッキーの組み合わせを照合する。
- 管理者の招待省略は、Google が現在のメールの所有を確認できる Gmail と Google Workspace のアカウントに限った。国外での処理先が変わった場合も同意を取り直せるよう、設定した版と処理国の組み合わせを同意の版として扱う。
- 利用規約・プライバシーの本文と、同意後の「支える」「率いる」への接続は後続。Google の実接続はこの票の試験に含めていない。

### 外に出る操作

Google への実接続、口座や鍵の設定、GitHub への押し出し、公開は行っていない。手順書の参照先として Google の公開文書を読んだ。
