# HTTP の入口

`buildApp` から `/api/view`・`/api/stream`・`/api/command` を登録する。
利用者は既存の認証部品から受け取る。ログイン・同意の情報と拠点の写しは `game.projection` から渡す。設定がなければ、同意前として命令を断る。

写しの状態と最終番号は、同じデータベースの写しから読む。SSE は `after` または `Last-Event-ID` の続きから本人の出来事を返す。
