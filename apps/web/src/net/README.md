# サーバーとの会話

`createWorldStore(createHttpTransport())` を作り、`start` で写しとSSEを読み、離れるときは `stop` する。画面は `subscribe` と `getSnapshot` から最新の状態と接続状態を読める。
番号を飛ばしたり、出来事だけでは写しを組み直せない変更が届いたりしたときは、サーバーから写しを読み直す。

番号（命令・作品・頼み）は `newId`（`id.ts`）で作る。`crypto.randomUUID` は、スマホから http で開くと使えない。
`prepareCommand` で作ったオブジェクトは再送にも同じキーを使う。試しの部屋や試験では `createFakeStream` に写しと時刻つきの出来事を渡せる。
