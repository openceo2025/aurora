# Aurora（仮称）

AIエージェントを体験するWebサービスを開発しています。港町の会社で、人格のある社員（AIエージェント）に話して任せると、社員が自分で考えて動き、本物ができて返ってきます。家具（本物の機能）・会社・社員を一歩ずつ増やし、複数の仕事を同時に進めます。方針は [docs/01-product.md](docs/01-product.md) の0、リリースまでの順番は [docs/09-plan.md](docs/09-plan.md)。

- `aurora` はフォルダ名だけの仮称です。公開する名前とドメインはオーナーが決めます。
- 操作はローカルのOpenCEOを参照し、公開版の会員・案件・実行環境はAurora側で運営します。

## 状態（2026-12-12）

手元のPCと、同じネットワークのスマホで試せます（`corepack pnpm run try`。手順は [docs/setup/local.md](docs/setup/local.md)）。

- できること：社員に話して頼む。働いているところを見て、口を挟む、止める。社員は、作ったものを動かして確かめ、エラーが出れば直してから報告する。できたゲームやアプリをその場で開いて使う（書いたことは、次に開いても、別の端末でも残る）。遊んでいてエラーが出たら、1回押して社員に伝える。文書を読む。続きの頼みで直してもらう。端末に保存する。
- `try` の社員は模擬で、外部のAIを呼びません。`try:live` にすると、同じ画面のまま実AIの社員に頼めます（費用は全員の合計で1日0.5ドルまで。スマホと同じ条件で、偽の応答では通しました。実AIでは、まだ通していません）。実AI（DeepInfra の GLM-5.3-Flash）の社員は、2026-12-12 に小さなゲームを1回作り、終わりまで遊べました。
- まだできないこと：複数の仕事を同時に進めること、仕事に合わせた街の動き、絵、URLでの公開、支払い、本番のURL。順番は [docs/09-plan.md](docs/09-plan.md)。

端末にだけ保存する前の版は、[オーナー用Sites](https://aurora-shioakari-playtest.mokoshgiruook.chatgpt.site/) で開けます（[各室の試遊リンクと更新手順](docs/setup/sites.md)）。

`corepack pnpm dev` で汐灯港を開けます。三つの航海記録から一つを選び、自分の名前を決めます。灯台ギャラリーの主・律に案内され、五人の社員から相棒を選び、机だけがある窓辺の会社で会話を始めます。机は最初からあり、望遠鏡・資料棚は条件を満たすと室内に置けます。作品を街に出すことや会社設立に合わせて港の風景が四段階で変わります。ギャラリーと制作会社、自由な企画、立ち絵の変更、作品を街に出すこと、空地への会社設立は鍵なしで試せます。ログインを用意していないときの港は、保存先がブラウザです。

俯瞰の部屋をすぐ試すには、開発サーバーの `/lab/world?interior=studio` を開きます。末尾を `west`（運河西）、`quay`（波止場）、`hill`（丘）、`gallery`（灯台ギャラリー）にすると、その建物に直接入れます。この試遊用の記録は画面を閉じると消えます。

部屋の物と商品の段は [Webサービス計画](docs/harbour-service-plan.md) にまとめています。

## 読む順番

| 文書 | 内容 |
|---|---|
| [docs/01-product.md](docs/01-product.md) | **方針（0）**、目的、相手、港町、中心の輪、守る決まり |
| [docs/02-oshi.md](docs/02-oshi.md) | 以前の「支える」入口の記録 |
| [docs/03-ceo.md](docs/03-ceo.md) | 港の会社と社員 |
| [docs/04-town-and-market.md](docs/04-town-and-market.md) | 外の世界、AIの街の売れ行き、利用者どうしの広場 |
| [docs/05-catalogue.md](docs/05-catalogue.md) | 旧入口の品ぞろえの記録（品目はやめた） |
| [docs/06-economy.md](docs/06-economy.md) | エネルギーとコイン、料金、上限 |
| [docs/07-architecture.md](docs/07-architecture.md) | 構成、データ、生成の関門、社員（AIエージェント）の実行、守り、配置 |
| [docs/08-quality-bar.md](docs/08-quality-bar.md) | 「100点」の中身 |
| [docs/09-plan.md](docs/09-plan.md) | リリースまでの段と票、モデルごとの担当、オーナーがやること |
| [docs/10-art-brief.md](docs/10-art-brief.md) | 立ち絵の量産（モデル、手順、枚数、検査） |
| [docs/11-engagement.md](docs/11-engagement.md) | 心理設計（続けたくなる流れと、払いたくなる場面） |
| [docs/director.md](docs/director.md) | 旧入口のふるまいの仕様（場面、指示文、絆、親密の表情、絵の選び方） |
| [docs/providers.md](docs/providers.md) | 外部サービスについて確認した事実と確認日 |
| [AGENTS.md](AGENTS.md) | 人と開発エージェントの作業ルール |
| [tasks/README.md](tasks/README.md) | タスク票の書き方と一覧 |

## 動かし方

```powershell
corepack pnpm install
corepack pnpm dev          # サーバー（127.0.0.1:4310）と画面（127.0.0.1:5273）を起こす
corepack pnpm dev:lan      # 画面を、同じネットワークのスマホから開けるようにする
corepack pnpm run try      # スマホから、模擬の社員に頼む（外部のAIを呼ばない）
corepack pnpm run try:live # スマホから、実AIの社員に頼む（費用がかかる。1日0.5ドルで止まる）
corepack pnpm run gate     # 検査をすべて実行する
```

`gate` は、タスク票、書式、型、lint（依存の向きを含む）、試験、データ、ビルド、空白を、この順で検査します。手元の準備の詳しい手順は [docs/setup/local.md](docs/setup/local.md)、入れた技術と版は [docs/setup/versions.md](docs/setup/versions.md) にあります。
