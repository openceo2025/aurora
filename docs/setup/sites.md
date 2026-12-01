# スマホで汐灯港を試す

スマホでオーナーのChatGPTアカウントにログインして開く。更新版も同じURLで試せる。[汐灯港の開発試遊版](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/)

| 入口 | 試せる場面 |
|---|---|
| [航海記録](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/) | 三つのファイルから選び、序章から遊ぶ |
| [汐風制作室](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/?interior=studio) | 開業時の空の会社 |
| [西運河編集社](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/?interior=west) | 煉瓦の編集室と設備 |
| [波止場図案社](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/?interior=quay) | 羅針盤の床の図案室と設備 |
| [風見工房](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/?interior=hill) | 星図の石床の工房と設備 |
| [灯台書房](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/?interior=bookshop) | 店主、本棚、刊行台 |

航海記録はその端末・ブラウザのIndexedDBに保存する。部屋への直接リンクは一時的な試遊用の会社を開く。通常の航海記録を続けるときは「航海記録」のリンクを使う。

## 次の版に更新する

1. ゲーム側で対象コミットを確認し、`corepack pnpm run gate` と変更に対応するブラウザ試験を通す。`corepack pnpm --filter @aurora/web build` で配信用の `apps/web/dist` を作る。
2. Sitesスキルで既存の「汐灯港｜Aurora 開発試遊版」を開く。プロジェクトIDは `appgprj_6b0e560360348191a8a38142be3c2012`。オーナーのみの閲覧範囲を引き継ぎ、専用のSitesソースを開く。
3. そのソースの `dist/` を今回のWebビルドと一致させる。旧版だけにあったファイルも差分に含める。Sites側のREADMEにゲームの元コミットを記録し、`.openai/hosting.json` のIDと配信フォルダを維持する。
4. 配信内容を静的サーバーで開き、スマホ幅で最初の航海記録と変更した場面のリンクを試す。Sitesのソース同期と梱包を行い、そのコミットとアーカイブをオーナー用の同じSiteへデプロイする。
5. Sitesがデプロイの成功とURLを返したら、試した場面の直接リンクをオーナーに渡す。

この配信先はブラウザで動く汐灯港の進捗確認に使う。会員用サーバーや決済サービスの本番配置は別作業。
