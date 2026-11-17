# つくり手の舞台

背景・立ち絵・台詞・声・選択肢・実物の制作物を見せる部品。仕事の判断、絵の選択、AIの呼び出しは持たない。`/lab/stage`は偽の制作処理だけで出会いから完成・発表・AI住民の反応まで通せる。

## 呼び出す側との境界

`StageDirector(actorId, { lastSeq?, homeId?, onGap? })`を作り、`accept(unknownEnvelope)`へ出来事を渡す。Zodで封筒と中身を確かめる。`subscribe/getSnapshot`はReactの`useSyncExternalStore`に対応する。

```tsx
const state = useSyncExternalStore(director.subscribe, director.getSnapshot);
return (
  <Stage
    state={state}
    actors={actors}
    background={roomUrl}
    onNext={director.next}
    onAnswer={(questionId, optionId) => {
      if (director.choose(optionId)) submitAnswer(questionId, optionId);
    }}
    onDiagnostic={director.record}
    onPublish={publishWork}
    connected={connected}
  />
);
```

- 台詞と質問は受信順に一つずつ出す。未回答の質問を「次へ」で飛ばさない。回答は`choose`で現地の選択状態を記録してから送信し、確定は`question.resolved`を待つ。Stageだけでも即時の姿勢と二重押し防止を出す。
- idとseqで重複・入れ替わりに対応し、知らないtypeは進む。既知の壊れた出来事、通し番号の欠け、同じ番号の衝突は診断と`onGap(afterSeq)`へ返す。再取得やSSEは呼び出し元の担当。先読みの列は3台詞、並び待ちの封筒は256件、既読idは2048件。
- `homeId`がある他の拠点の出来事は順番だけ進める。台詞の別の人物は登録済みの見た目へ替わる。知らない人物は別人の顔で代用せず知らせる。
- `step.progress`のpreview、割合、残高、完成作品、AI住民/人の反応は、届いた値だけを出す。実物の文章・コード・JSON・画像・音声・映像・sandboxのHTMLを開ける。文字や完成率を待ち時間の飾りとして増やさない。

## 絵の一覧と差し替え

`StageActor`にid/name、Lookのid/sprites/themeColor/artDir、manifestを渡す。絵の番号は`content/sprites.json`と同じ。サーバーが運ぶ`agent.line.spriteId`だけを出し、同じ番号が3回続いたときも勝手に選び直さず診断へ記録する。絵を3回続けない仕事は指示とサーバーの担当。

```json
{
  "defaultSprite": "neutral_2",
  "sprites": {
    "neutral_2": { "1024": "1024/neutral_2.webp", "2048": "2048/neutral_2.webp" },
    "neutral_blink": { "1024": "1024/neutral_blink.webp", "2048": "2048/neutral_blink.webp" },
    "joy_2": { "1024": "1024/joy_2.webp", "2048": "2048/joy_2.webp" }
  }
}
```

配信用の一覧を`assets/looks/<Lookの番号>/manifest.json`として持つ。呼び出し元が`loadSpriteManifest(url)`で一覧を検査し、相対URLを一覧の場所から解決して渡す。本物への差し替えは、同じ番号のWebPと一覧の内容を置き換える。150枚を一度に読まない。画面の高さ×最大2倍の密度が1024を超えると2048を選び、2048がなければ1024へ戻す。`chooseResolution`には通信節約の指定も渡せる。

登録にない番号・欠けた番号はdefaultSpriteに戻して記録する。画像の読み込み失敗も記録し、ふつうの絵に戻る。それも失敗したときは台詞を続けて読み込みの知らせを出す。背景は前の絵を残す。現在と次の数枚だけを先読みし、画像の約束のキャッシュは8件・一度の先読みは4件まで。

`placeholder-art.ts`は自作のSVGをプログラムで描く。直22歳・澄香27歳、各20種（通常/まばたき/9感情の強さ2/作業5種/親密4種）と朝昼夕夜の部屋。実制作の150枚が入ったと主張するものではない。

## 文字・声・動き

文字は書記素単位で24msごと、句読点で240msあける。全文表示、次へ、自動送り、履歴の層がある。画像が用意できた台詞から、文字・表情と声の再生要求を同じ更新で始める。音量と消音、ブラウザが止めた音声を手動で再生する操作がある。次へ進むと前の声を止め、古い再生Promiseで新しい声を上書きしない。

呼吸4秒、台詞の頭の小さなうなずき、画像の混ぜ合わせ120ms、背景360ms。呼吸の原点は足元側。ふつうの絵が出ていて、neutral_blinkを持つときだけ3〜6秒間隔でまばたきし、12%で2回閉じる。動かすCSSはtransformとopacity。動きを減らす設定では呼吸・まばたき・うなずきを止める。

録り置き音声は`preloadVoices`と次の台詞から先読みする。最大4音源、先読み3件。`VoicePlayer`と`SpriteReader`は試験用に差し替え可能。`fixtures/*.ogg`はローカルのMicrosoft Haruka Desktopで作った日本語の検査用録音で、本番の声の採用とは別。生成元のPowerShellも同じフォルダにある。外部AIや有料APIは呼んでいない。

## 試しの部屋と検査

`/lab/stage`の「場面を試す」で人物、開始場面、1/3/20倍速、時間帯、利用者の言葉、失敗、切断を選べる。表情一覧は20種。設定を開いている間は偽の処理と自動送りを止める。試しの処理は検査用の原稿そのものを途中から届け、発表後の反応は全て「AI住民」と表示する。

```powershell
corepack pnpm run gate
corepack pnpm --filter @aurora/web exec playwright test -c src/stage/playwright.config.ts
corepack pnpm --filter @aurora/web exec playwright test -c src/stage/playwright.flow.config.ts
corepack pnpm --filter @aurora/web build
corepack pnpm --filter @aurora/web exec playwright test -c src/stage/playwright.performance.config.ts
```

通常のgateはオフラインでブラウザを必要としない。別の画面試験は360×640/390×844/430×932と横向き2種で、はみ出し、全文と次へ、履歴、選択、実物の作品、切断、表情一覧、実際の呼吸・まばたき/動きを減らす設定を確認する。基準画像は`__screenshots__`の出会い・選択・完成。

性能の記録は`.results`にJSONとChromeのtimelineを出す。`measurements/desktop-performance.json`はPCの本番ビルド、390×844、CPU4倍制限、4G模擬（下り1.6Mbps/上り0.75Mbps/遅延150ms）、2回目の結果。最終の記録は表示765.1ms、音声の再生要求から88.5ms、文字の頭から音が鳴るまで85.1ms、長いタスクは0件。前の記録では最初の開始に55msが1件あり、desktop-performance-previous.jsonにも残した。**これは中位Androidの実機確認の代わりではない。** 実機のChrome記録で引っかかりがないことは未確認で、T-006は完了扱いにしていない。

絵を差し替えるときは、試しの部屋の「差し替える絵の一覧の場所」に同じサーバー上のmanifest.jsonのURLを入れ、「この人の絵を読み込む」を押す。Viteで手元から配る場合はapps/web/public/assets/looks/<番号>/へJSONとWebPを置く。HTTP/HTTPSだけを受け取り、相対の画像URLを一覧の場所から解決する。通常の絵がない一覧・取得失敗・資格情報付きURLは拒む。境界の検査用にwebから直接zod（catalogの4.6.7、MIT）を使う。contractsの型は変えない。

2026-11-17にAndroid Chrome 138で初回の実機測定を受信した。35.515秒で9台詞と3録音、制作・発表まで進んだが、90/53/89msの長いタスクがあり、数値条件は未達。匿名化した記録は`measurements/android-initial.json`。受信境界での検査を保ちながら偽の発行側の重複検査と通知の集中を除き、最初の窓の再作成と旧画像の残りを修正した。

機種はオーナー申告のHuawei P20 lite。実際の動作が滑らかだったため、オーナーが今回の出来上がりを受け入れ、追加の再測定を必須にしない判断をした。`measurements/android-acceptance.json`に体感と受け入れを別記する。修正後の実機再測定と長いタスク0件の実測は未実施のまま区別し、T-006はこの受け入れで完了としている。
