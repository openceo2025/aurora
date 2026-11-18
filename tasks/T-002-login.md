---
id: T-002
title: ログインと利用者（Google、同意、招待）
model: opus
wave: 1
status: in_progress
deps: [T-001]
owns: [apps/server/src/auth/**, apps/server/src/users/**, apps/server/migrations/0010_users.sql, apps/web/src/features/entry/**, docs/setup/google-login.md]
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
