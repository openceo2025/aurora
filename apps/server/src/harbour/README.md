# 汐灯港の本

`createHarbour` に、データベース、台帳、生成の関門、置き場、文章モデルを渡す。`commands` を `buildApp` の `game.commands` へ、`read` を `game.projection` の `harbour` へ登録する。ワーカーの `workOne` は原稿を作っている本を1冊進める。生成の関門の `workOne` は呼び出し側が回す。

- 依頼（`harbour.commission`）は本と出来事を足す。本の番号は画面が発行し、同じ番号・同じ内容の再送は元の本を返す。会社は最初の制作室だけ。
- 原稿は関門に冪等キー `harbour:<本>:draft` で1回だけ登録する。予約は0Eで、原価は台帳に記録する。結果を受けたら、本の状態と出来事を同じトランザクションで変える。
- 刊行（`harbour.shelve`）は本の状態、刊行祝い（`milestone`、冪等キー `harbour:<本>:shelve`）、出来事を、命令の受付と同じトランザクションで確定する。
- 本は（利用者、本）で分ける。写し・命令・ワーカーは、いつも利用者で絞る。
- `localHarbourWriter` はローカルの試用だけで使う模擬の書き手。外部のAIは呼ばない。
- 実AIでは、通常起動の `AURORA_LIVE_HARBOUR=1` でつなぐ（`story-startup.ts`）。原稿は DeepInfra の標準のモデル（GLM-5.3-Flash）で書き、標準が処理の前に断ったときだけ控え（DeepSeek V4.1 Flash）で書き直す。結果が分からない失敗では切り替えも再試行もせず、本は `failed`、予約は戻る。
- `live-harbour.ts`（`live:harbour -- --run`）は、メモリのDBで一冊を実AIに通して数を確かめる。オーナーの了承があるときだけ実行する。
