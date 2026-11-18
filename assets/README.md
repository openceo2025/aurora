# assets の置き場

配信用に軽くした絵を置く。元の絵は `art-src/`（Git に入れない）。立ち絵の配信用ファイルは容量が大きいので、`assets/looks/` も Git に入れない（`.gitignore` にある）。

## 作る

```powershell
corepack pnpm run art
corepack pnpm run art --only m001
```

- 入力は `art-src/looks/<人物の番号>/<絵の番号>.png` と、基準の絵 `art-src/looks/<人物の番号>/anchor.png`。たとえば作画ツールが出した `m001/smile_2.png` をそのまま使い、選んだ基準絵を同じ場所に `anchor.png` として置く。絵の番号は `content/sprites.json` の目録を使う。数字だけの番号でも処理できる。
- 出力：`assets/looks/<人物の番号>/<絵の番号>@1024.webp` と `@2048.webp`、`manifest.json`、`art-src/looks/<人物の番号>/_sheet.png`（一覧の1枚）。
- ほかの絵：`art-src/backgrounds/`、`art-src/maps/`、`art-src/doors/` の PNG・JPEG・WebP から、`assets/backgrounds/`、`assets/maps/`、`assets/doors/` に、長辺 2048 と 1024 の WebP（`<名前>@2048.webp`、`<名前>@1024.webp`）を作る。
- `--only` を付けると、その人物の立ち絵だけを処理する（ほかの絵は触らない）。

同じ入力で2回動かしても、出力の中身は変わらない。変わっていないファイルは書き直さない。処理の決まりを変えたときは `tools/art/build.mjs` の `TOOL_VERSION` を上げる。

## 出来上がりの見方

- 高さ 1024 の立ち絵は、1枚 200KB 以内になるように品質を自動で下げる。2048 は高さ優先。
- 背景は四隅から読んだ単色を透明にする。縁に残る背景の色は、近くの芯の色から混ざり具合を解いて取り除く。
- 足元の位置と横の中心を基準の絵に合わせる（平行移動だけ。拡大・縮小はしない）。
- 高さのずれが 3% を超える絵は、変換せずに「描き直し」として `manifest.json` の `status: "redraw"` に残す。配信用の WebP は作らない。
- 四隅が透明でない、人物が枠の端で切れている、別の番号なのにほぼ同じ絵、のどれかに当たる番号は、`_sheet.png` で赤い枠と × を付ける。
- `manifest.json` には、番号、元の大きさ、元ファイルと出力の指紋（sha256）、変換のずれ、検査の結果、出力の容量と品質を残す。`neutral_2` がそろうと、ADV が読む `defaultSprite` と `sprites` も出す。200,000バイトを超えた1024版は赤い印を付け、ADV に渡す一覧から外す。

## 置き場へ入れる

1. オーナーの PC で `corepack pnpm run art` を回す。
2. `art-src/looks/<人物の番号>/_sheet.png` を開いて、番号と絵を見る。赤い印が付いた番号は、気になるものを描き直しに回す。
3. `assets/looks/` を、VPS のディスクの決めた場所へ、フォルダの形のままコピーする（例：`/srv/aurora/assets/looks/…`）。
4. アプリは、作品と同じ出し入れ口から配る。画面は次に出そうな数枚だけを先に読み、`@1024` を使う。印刷用には `@2048` を使う。
5. `manifest.json` は、どの番号があるかを知るために、配信用ファイルと同じ場所へ置く。

`assets/looks/` は Git に入れない。`assets/backgrounds/`、`assets/maps/`、`assets/doors/` は小さめなので、必要ならこれまでどおり Git に入れてよい。
