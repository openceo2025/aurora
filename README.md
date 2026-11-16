# Aurora（仮称）

AIのつくり手たちが本当に作品を作る世界に、利用者が「会社を率いる人」または「いちばん近くで支える人」として関わる、スマホ向けの公開サービスです。

- `aurora` はフォルダ名だけの仮称です。公開する名前とドメインはオーナーが決めます（期限 2026-11-15）。
- ローカルで使う OpenCEO とは別の製品です。OpenCEO のコードは持ち込まず、ゼロから作ります。

## 状態（2026-11-12）

設計文書、共通の型（`packages/contracts`）、作業ルール、第1波のタスク票だけがあります。動く画面とサーバーはまだありません。外部サービスには何もつないでいません。

## 読む順番

| 文書 | 内容 |
|---|---|
| [docs/01-product.md](docs/01-product.md) | 目的、相手、二つの入口、中心の輪、守る決まり |
| [docs/02-oshi.md](docs/02-oshi.md) | 「支える」入口の体験 |
| [docs/03-ceo.md](docs/03-ceo.md) | 「率いる」入口の体験 |
| [docs/04-town-and-market.md](docs/04-town-and-market.md) | 外の世界、AIの街の売れ行き、利用者どうしの広場 |
| [docs/05-catalogue.md](docs/05-catalogue.md) | 作れるものの品ぞろえ |
| [docs/06-economy.md](docs/06-economy.md) | エネルギーとコイン、料金、上限 |
| [docs/07-architecture.md](docs/07-architecture.md) | 構成、データ、生成の関門、安全、配置 |
| [docs/08-quality-bar.md](docs/08-quality-bar.md) | 「100点」の中身 |
| [docs/09-plan.md](docs/09-plan.md) | 日程、モデルごとの担当、オーナーがやること |
| [docs/10-art-brief.md](docs/10-art-brief.md) | 立ち絵の量産（モデル、手順、枚数、検査） |
| [docs/11-engagement.md](docs/11-engagement.md) | 心理設計（続けたくなる流れと、払いたくなる場面） |
| [docs/director.md](docs/director.md) | ふるまいの仕様（場面、指示文、絆、親密の表情、絵の選び方） |
| [docs/providers.md](docs/providers.md) | 外部サービスについて確認した事実と確認日 |
| [AGENTS.md](AGENTS.md) | 人と開発エージェントの作業ルール |
| [tasks/README.md](tasks/README.md) | タスク票の書き方と一覧 |

## 動かし方

```powershell
corepack pnpm install
corepack pnpm dev          # サーバー（127.0.0.1:4310）と画面（127.0.0.1:5273）を起こす
corepack pnpm dev:lan      # 画面を、同じネットワークのスマホから開けるようにする
corepack pnpm run gate     # 検査をすべて実行する
```

`gate` は、タスク票、書式、型、lint（依存の向きを含む）、試験、データ、ビルド、空白を、この順で検査します。手元の準備の詳しい手順は [docs/setup/local.md](docs/setup/local.md)、入れた技術と版は [docs/setup/versions.md](docs/setup/versions.md) にあります。
