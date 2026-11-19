# 出来事

業務状態を更新したトランザクションで `appendEvent(tx, userId, at, event, homeId?)` を呼ぶ。利用者ごとの番号を増やし、出来事を足す。
`delta` は `createDeltaHub` の本人宛ての購読へ送り、DBと通し番号は使わない。確定した出来事は通常の封筒で保存する。
