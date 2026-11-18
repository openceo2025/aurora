# 作品づくり

`createProjects` で作った命令を `buildApp` の `game.commands` へ登録し、`game.projection` から `readProjectViews` で拠点の段・質問・作品を読む。
ワーカーの `workOne` は待ち行列と作品を進める。運用時の台帳には、同じトランザクションで `wallet.changed` を保存する関数を渡す。

価格・段の原価の見積もり・媒体の接続口を呼び出し側で設定する。作品の価格は始めに1回予約する。実費は段の生成ごとに関門で記録する。
終了した作品の段について、後から新しい生成を始めない。完了済みの段は、ワーカーが止まっても生成を繰り返さない。

品目の追加は [docs/recipes.md](../../../../docs/recipes.md) を参照する。
