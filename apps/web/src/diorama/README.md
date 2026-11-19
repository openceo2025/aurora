# 小さな制作室

PixiJS 8.22の箱庭。仕事の判断やAIの呼び出しは持たない。`OfficeEngine`へ検査前の出来事を渡し、`Office`で表示する。`/lab/office`は外部につながらない偽の制作処理で、6人の短い展示づくりを通せる。

```tsx
const engine = new OfficeEngine(OfficeDefinition.parse(officeJson), people, {
  initialCount: 6,
  homeId,
  onGap: (after) => requestReplay(after),
  onTalk: (agentId) => openConversation(agentId),
  onSound: (sound) => soundPort.play(sound),
});
engine.accept(receivedEnvelope, performance.now());
// <Office engine={engine} time="morning" onStart={startJob} onStats={showStats} />
```

`people`は`OfficeAgent.parse`済みの人物一覧（最大20人）。id、name、art、出発するtile、初期の待機種を渡す。`agent.joined`が届く人の見た目と名前も先に登録する。未知の人物は別人で代用せず診断へ残す。新規の人物情報を取得した呼び出し元は、更新済み一覧で部屋を組み直す。時計には出来事の日時でなく同じページの`performance.now()`を使う。世界の通し番号から再開する場合は、出来事を先頭から渡す。

## 出来事と描画

- `agent.activity`から`ACTIVITY_STATION`で持ち場を決め、8方向A*で移動する。斜めの一歩は両隣の直交マスが床のときだけ許す。道は目的地が変わったときだけ作る。移動開始・最後・曲がる前を減速する。
- `idle/waiting/resting`だけが給湯室・窓辺・同僚の机へ行ける。作業中や失敗中に、仕事と関係ない散歩を足さない。通常の待機の絵も4コマあり、3秒以上の静止を避ける。動きを減らす設定では装飾のコマ送りを止める。
- noteは受信時から5秒。画面では一行を省略し、押すと届いた全文を開く。重なる一行は上へずらし、上端に入りきらない分は表示しない。試し方の人物一覧からも現在の全文を読める。
- `step.started`で担当を記録。`step.failed`はその担当だけが頭を抱える。再試行の成功や活動変更を表示側で作らない。`work.completed`の作った人は分身の周りへ集まり、近くにいる他の人は3秒拍手する。
- `step.progress/completed`の実物のpreviewは、担当の作業台の小さな画面と、押すと開く層へ渡す。文章は届いた本文の一部を作業台へ置く。画像は届いた画像を置く。音声・映像・HTMLは開いた層で再生/表示する。割合・残高・完成作品をクライアントで推測しない。
- 重複・順序の入れ替わり・知らないtypeに対応。欠けは`onGap(afterSeq)`へ返す。既知の壊れた出来事は捨てて再同期を頼む。待ち行列256件、既読id2048件。ネットの接続は呼び出し元の担当。

## 操作と音の口

床を押すと分身が歩き、人を押すと隣へ着いてから`onTalk(id)`を一度呼ぶ。2回押すとその人へ寄り、最初の押下の会話通知は取り消す。指でパンし、離すと慣性で止まる。つまんだ中心を保って1〜4倍に拡縮し、離すと整数倍に落ち着く。部屋の端から外へ出ない。描画と拡大はnearestで、位置を画素に丸める。

`onSound`には`step/typing/complete`だけを渡す。歩行と打鍵はコマが変わったとき、同じ人で180ms以上あける。音源はこの票に含まない。接続する側で小さい音量と消音を持つこと。試しの部屋は接続口の回数だけを数え、音は鳴らさない。

## 仮絵と差し替え

自作のプログラム`assets/generate_placeholders.py`が、既存作品を写さず長方形だけで描く。標準Pythonのみ。通常のgateでは動かさない。違う内容があると上書きせず止まる。自分の生成した同名ファイルを再作成する場合だけ`--force`を使う。本物の絵に差し替えた後は実行しない。

- `assets/office.json`：tileSize=32、幅/高さ、`.`が床・`#`が壁の行、分身の出発点、家具と持ち場。家具の`frame`はtiles.jsonの番号。x/y/w/hはマス単位、solidは全体・rimは外周（下中央が入口）・noneは通行可。`foreground`は人物の前に重ねる絵、`behind`は後ろへ置く家具。9種類の持ち場と歩ける席を検査する。
- `assets/people.json`：標準Spritesheet形式。`frames`は切り出す矩形、rotated=false、trimmed=false、sourceSize/spriteSourceSize。`animations`は順序つきframe名の配列。`meta.image`は同じフォルダのPNG/WebP/SVG名、scale="1"。
- 人物は全て32×48、足元中央が原点。artが`agent_00`なら、`agent_00_walk_n/e/s/w`に各8コマ以上。`idle/sit/stand/cheer/worry/clap`は各n/sに4コマ以上。左右向きの作業はsを共有する。userにも同じ組を用意する。20人+分身で1680コマ、1024×2544の1枚。
- `assets/tiles.json`も同じ矩形形式。床32×32、他の家具は任意の矩形。家具の下端が占有マスの下端。壁は32×48。生成時の18種類の番号を保つかoffice.jsonから参照を更新する。

絵とJSONを同じフォルダで差し替えればTypeScriptを直す必要はない。SVGは生成元の閲覧用、配信の初期設定はPNG（people 75,918B / tiles 3,583B）。ZodでJSONを検査してから、Viteが返した画像URLで読み込む。共有する二枚を最初にGPUへ送り、画面の作り直しで共有textureを壊さない。

## 検査と限界

```powershell
corepack pnpm run gate
corepack pnpm --filter @aurora/web test:visual:office
corepack pnpm dev:lan
```

道探し、全Activityの対応、担当と失敗、5秒の一行、重複・順序・未知の出来事、到着後の会話、完成、カメラの慣性と整数倍をオフライン試験する。別のPlaywrightで実際のPixi描画・制作物・失敗・通信帯・360×640〜430×932と横向きのはみ出しを検査し、`__screenshots__/office-mobile.png`と比較する。

`measurements/desktop-fps.json`はPCのChrome、390×844、通常の動きで20人を動かした実測。8回の表示は59.93〜60.07fps、うち1回は20人全員が歩行中だった。これはAndroidの証拠ではない。中位Androidの60fpsと指での感触は、実機確認が残っている。

毎コマの更新は数値と既存のSprite/Container/配列を再利用し、Reactの状態は毎秒の計測と出来事の変更時だけ更新する。新しい道・文字・アセットは目的地や入力が変わったときに作る（同時の自律目的地選びは1コマ2人まで）。Pixi内部の割り当てがゼロであるという保証はしていない。

2026-11-17にAndroid Chrome 138から初回の実機測定を受信した。20人同時歩行で59.54〜59.55fps（端末の描画間隔の中央値16.8ms）だったが、定常中の41.94fpsへの落ち込みがあり、数値条件は未達。匿名化した記録は`measurements/android-initial.json`。床を独立した描画群にして、人の重なり順が変わっても床の命令は作り直さない。閉じた名簿の構築も減らし、人数変更は試し方を閉じてから行う。

機種はオーナー申告のHuawei P20 lite。実際の動作が滑らかだったため、オーナーが今回の出来上がりを受け入れ、追加の再測定を必須にしない判断をした。`measurements/android-acceptance.json`に体感と受け入れを別記する。修正版の実機再測定は未実施で、全時間60fpsの実測達成とは区別し、T-007はこの受け入れで完了としている。
