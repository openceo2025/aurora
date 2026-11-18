# Google ログインの設定

## Google 側で作るもの

1. Google Cloud コンソールで対象プロジェクトを開く。Google Auth Platform の「ブランディング」と「対象」を設定する。外部の知人で試用する場合は外部を選び、テスト中は対象者をテストユーザーに加える。
2. 「クライアント」で種類が「ウェブ アプリケーション」の OAuth クライアントを作る。承認済みのリダイレクト URI に、本体のオリジンに `/api/auth/callback` を足した URL を一字ずつ同じ形で登録する。末尾にスラッシュを足さない。
3. 発行されたクライアント ID とクライアント シークレットを、Aurora ルートの `.env` の `GOOGLE_CLIENT_ID` と `GOOGLE_CLIENT_SECRET` に入れる。認可範囲は `openid email profile`。ブラウザー用のライブラリや追加の Google API は使わない。

例として、本体が `https://aurora.example.test` なら、登録する URI は `https://aurora.example.test/api/auth/callback`。開発PCのループバックを登録する場合、`http://localhost:5273/api/auth/callback` のように、実際に開くホスト名・ポートと合わせる。

Google の手順は [ウェブサーバー向け OAuth 2.0](https://developers.google.com/identity/protocols/oauth2/web-server) と [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) を参照する。

## Aurora 側に入れる設定

| 名前 | 入れるもの |
|---|---|
| `AUTH_MODE` | `google` |
| `PUBLIC_ORIGIN` | ブラウザーで開く本体のオリジン。本番は HTTPS |
| `GOOGLE_CLIENT_ID` | ウェブ アプリケーションのクライアント ID |
| `GOOGLE_CLIENT_SECRET` | そのクライアントのシークレット |
| `SESSION_SECRET` | 32文字以上の乱数。本番は必須。変えると既存の認証が無効になる |
| `ADMIN_EMAILS` | 招待を省く管理者のメール。複数はカンマ区切り。Google が所有を確認できる Gmail または Google Workspace のアカウントを指定する |
| `CONSENT_VERSION` | 利用規約・プライバシーの説明の版。例は `trial-1`。本文が変わるたびに上げる |
| `PROCESSING_COUNTRIES` | 会話の処理先の国名。例は `米国`。複数はカンマ区切り。利用条件の画面に表示する |

版と処理国の組み合わせで同意を記録する。処理国を変更すると、以前の画面からの同意は通らず、利用者は新しい一覧を見て同意する。利用規約とプライバシーのリンクは、本文が入るまで仮の案内を表示する。

Aurora の前の中継サーバーやアクセス解析でも、認可コードが入る `/api/auth/callback` の問い合わせ文字列と、Cookie・Authorization ヘッダーをログに残さない。移行 `0010_users.sql` を適用してからログインを使う。

## 招待

手元の試験データベースに1回分の招待を作るには、Aurora ルートから次を実行する。実行前に `.env` の接続先を確認する。

```powershell
corepack pnpm --filter @aurora/server exec node --env-file-if-exists=../../.env src/auth/issue-invite.ts 1
```

最後の数は有効回数（1〜100）。コードは発行した端末に一度だけ表示する。参加者に個別に渡し、作業ログやリポジトリには書かない。コードの残り回数は、新規登録が成立したときに1回分減る。既存の利用者は同じ Google アカウントでそのまま再ログインできる。

外部の Google と通信せずに画面を確認するには `/lab/entry` を開き、招待コード「おためし」で進む。サーバーの結合試験は偽の Google 応答を使う。
