---
id: T-017
title: 外部の準備（文章のAI：DeepInfraの口座と鍵）
model: owner
wave: 1
status: done
deps: []
owns: []
---

## 目的

オーナーにしか出来ない外部の準備を済ませる。鍵は `.env` にだけ置き、チャットにもリポジトリにも貼らない。

## 決まったこと（2026-12-06、オーナー決定）

- 文章の標準の頭脳は DeepInfra にした（[providers.md](../docs/providers.md) の2）。はじめに OpenRouter を通す案はやめた。
- 港の試用の安全審査は OpenAI を使わず、DeepInfra の作品審査だけで行う。OpenAI の契約枠連携の申請は要らない。
- 絵・音・声の口座、公開する名前、ドメイン、Googleログイン、Stripe、規約の見直し、専門家の確認は、この票に含めない。使う段階で、[Webサービス計画](../docs/harbour-service-plan.md) の「契約後の着手順と出荷判定」に沿って準備する。

## やること

| すること | 置く名前（`.env`） |
|---|---|
| DeepInfra の口座と鍵。少額を前払い | `TEXT_HOUSE_API_KEY`。あわせて `TEXT_HOUSE_BASE_URL=https://api.deepinfra.com/v1/openai`、`TEXT_HOUSE_MODEL=zai-org/GLM-5.3-Flash`（2026-12-07に DeepSeek から変更） |

- 使った分は、管理画面と DeepInfra の画面の両方で見る。
- 口座や鍵を作る操作を、開発エージェントに任せない。

## 出来上がりの条件

- DeepInfra の鍵があり、前払いのクレジットが入っている。

## 報告

- 2026-12-06、オーナーが DeepInfra の鍵を用意し、クレジットを入れた。鍵の値は、チャットにもリポジトリにも出していない。
- `.env` への登録はオーナーが行う。実AIへの最初の接続確認（`corepack pnpm --filter @aurora/server run live:text`）は、オーナーの了承を得てから、この票の外で行う。
