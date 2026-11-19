# 立ち絵の試し描きとローカル作画

確認日：2026-11-16。T-022 は **完了**。比較の8ファイルを取得・SHA-256照合済み。基準絵の選定をオーナーが委任し、参照64枚と2人×20枚×2モデルの差分80枚を生成・測定した。Windowsでの実際の停止再開・ロック復旧と、同じ画像の補正後の再検査も済んだ。**売上条件を確認し、最終検品・モデル選定・検査基準もオーナーから委任され、決定した。** 最終決定は15節。14節以前は比較と確認の各時点の記録。

## 1. 今回確認した PC

`nvidia-smi` と Windows の読み取りで、RTX 3080 Ti・VRAM 12,288MiB、RAM 64GiB を確認。調査開始時の C ドライブの空きは約146GB。ほかの作画を止めたり、既存の ComfyUI を変更したりしていません。

タスク票の「モデルのダウンロードと ComfyUI の起動は、オーナーの了承を得てから」に従います。現在の取得計画は `tools/sprites/downloads-flux-comparison.json`。8ファイル、約27.17GB。旧 `downloads.json` の13ファイルをまとめて取得しない。リビジョン、容量、SHA-256、配布元 URL を固定しました。展開・一時ファイル・生成画像を含め100GB以上の空きが必要です。空きが少なくなったら量産前に置き場を見直します。

## 2. ライセンス

以下はすべて2026-11-15に公式のモデルカード・ライセンスを確認。商用利用可は利用条件への適合を前提とし、生成物の権利や第三者の権利の確認とは分けます。

| 対象 | ライセンス・商用 | 公式の出どころ | 今回の扱い |
|---|---|---|---|
| FLUX.2 klein **4B** | Apache-2.0、商用可 | [BFL](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B)、[Comfy配布](https://huggingface.co/Comfy-Org/Flux-2-Klein-4B) | 主力候補。通常の BF16 と CPU 退避を最初の測定条件にする。4ステップ |
| klein 用 Qwen3-4B encoder・flux2 VAE | 同じ Apache-2.0 の配布に含まれる | [Comfyモデルカード](https://huggingface.co/Comfy-Org/Flux-2-Klein-4B) | 一覧のファイルだけ。9B/dev の重みは入れない |
| Qwen-Image-Edit-2511 | Apache-2.0、商用可 | [Qwen](https://huggingface.co/Qwen/Qwen-Image-Edit-2511)、[Comfy配布](https://huggingface.co/Comfy-Org/Qwen-Image-Edit) | 予備候補。FP8 mixed、40ステップ。CPU 退避を使う |
| Qwen 用 encoder・VAE | Apache-2.0 の配布 | [Comfy配布](https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI) | この配布の encoder と VAE だけ。Qwen-Image 2.1 の重みは使わない |
| Animagine XL 4.0 | CreativeML Open RAIL++-M、商用可。利用制限、再配布時の条件あり | [モデルカード](https://huggingface.co/cagliostrolab/animagine-xl-4.0)、[採用されている元ライセンス](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0/blob/main/LICENSE.md) | 2次元の基準絵候補。作品名・人物名・作家名をタグに入れない |
| Z-Image Turbo | Apache-2.0、商用可 | [開発元](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo)、[Comfy配布](https://huggingface.co/Comfy-Org/z_image_turbo) | 2.5次元・写実の基準絵候補 |
| DINOv2 base | Apache-2.0、商用可 | [開発元コードと重みのライセンス](https://github.com/facebookresearch/dinov2/blob/main/LICENSE)、[重み](https://huggingface.co/facebook/dinov2-base) | 人物領域を切り出した画像特徴の近さ。CPU で検査。顔認証ではない |
| ComfyUI | GPL-3.0。商用の内部利用可。ソフトの再配布には条件あり | [LICENSE](https://github.com/Comfy-Org/ComfyUI/blob/master/LICENSE)、[v0.45.0配布](https://github.com/Comfy-Org/ComfyUI/releases/tag/v0.45.0) | 別フォルダに portable cu126 を展開。サービスには組み込まず、元画像を作るためだけに使う |
| 追加の拡張・LoRA | なし | [標準ノードの公式ソース](https://github.com/Comfy-Org/ComfyUI) | `--disable-all-custom-nodes`。未確認の拡張・重みを増やさない |

公式には [4BのFP8版](https://huggingface.co/black-forest-labs/FLUX.2-klein-4b-fp8) もあります。今回は承認対象の一覧を増やさず、まず通常版の CPU 退避で測る計画です。動かない場合は、理由と新しい取得量を記録してから入れ替えます。モデルカードの約13GBという目安や他GPUの速度は、このPCの実測ではありません。

Python 検査は、専用 portable に含まれる PyTorch・Transformers・Pillow・NumPy を使用する計画です。リポジトリの依存は追加しません。専用環境が出来てから実際の導入版とそのライセンスを確認・記録するまで、環境導入済みとはしません。システムの Python や既存の作画環境に追加インストールしません。

## 3. 入れる（了承後）

例の置き場は `C:\Users\satof\Documents\Codex\2026-11-15\gpt\work\aurora-comfy`。手元の元画像・状態はリポジトリの `art-src/`（Git対象外）。ダウンロード先と既存のステイルメイト用 ComfyUI を共有しません。

```powershell
# 一覧を表示するだけ。ネットワーク・取得なし
python tools/sprites/download.py --root <専用の置き場>

# オーナーの了承がある区分だけを指定する
python tools/sprites/download.py --root <専用の置き場> --groups primary,backup,base --approved-download
```

中断した取得は `.part` から再開し、容量と SHA-256 を照合します。既存の完成ファイルがハッシュと違う場合は上書きしません。取得スクリプトは ComfyUI を起動しません。

`downloads/ComfyUI_windows_portable_nvidia_cu126.7z` を専用の置き場に展開します。重みを二重にコピーすると空きが足りなくなるため、専用の置き場に次の `aurora_models.yaml` を作り、取得済みの `models/` を直接参照します。`base_path` は実際の専用フォルダに合わせます。`dinov2-base/` はそのまま検査に使います。元の環境の設定は読み込ませません。

```yaml
aurora:
  base_path: C:/Users/satof/Documents/Codex/2026-11-15/gpt/work/aurora-comfy
  diffusion_models: models/diffusion_models
  text_encoders: models/text_encoders
  vae: models/vae
  checkpoints: models/checkpoints
```

専用 portable の `python_embeded/python.exe` で `import torch, transformers, PIL, numpy` が通り、`torch.cuda.is_available()` が真であることを確認します。足りない場合はここで止めて記録します。別環境に依存を入れて補いません。

## 4. 起動と準備（了承後）

専用 portable 内で、ウィンドウを増やさず、次を専用ターミナルで実行します。

```powershell
.\python_embeded\python.exe -s ComfyUI\main.py --listen 127.0.0.1 --port 8190 --lowvram --offline --disable-all-custom-nodes --disable-auto-launch --extra-model-paths-config .\aurora_models.yaml --user-directory .\user --input-directory .\input --output-directory .\output --temp-directory .\temp
```

8190 が使われていたら、既存プロセスを終了せず、空いている番号を選び、設定の `endpoint` も変えます。外部公開はしません。終了はこの専用ターミナルで Ctrl+C。生成器の起動・終了と、実行役の起動・終了は別です。

`config.example.json` を `art-src/sprites/config.json` にコピーし、`python` を専用 portable の絶対パス、`dinoModel` を取得したローカルフォルダに変えます。`models` は生成済み `tools/sprites/workflows/models.json` と同じにします。

API ワークフローは標準ノードだけで自作しました。参考は [FLUX公式例](https://github.com/Comfy-Org/workflow_templates/blob/main/templates/image_flux2_klein_image_edit_4b_distilled.json) と [Qwen公式例](https://github.com/Comfy-Org/Subgraph-Blueprints/blob/main/Image%20Edit%20%28Qwen%202511%29.json)。FLUX 2/3の基準絵ワークフローは専用0.45.0で実際に生成成功。参照つきの編集ワークフローは入力定義の照合済みだが、画像生成は基準絵の選択後に確かめます。

FLUX は参照4枚を別々の潜在表現として渡します。Qwen Plus の入力は3枚なので、正面・斜めを別々に渡し、横顔と顔寄りを標準 `ImageStitch` で1枚に連結します。どちらも4つの視点を使います。Qwen の連結が人物の一貫性に与える影響も比較対象です。

## 5. 試し描き

直（男・2次元）と澄香（女・写実）。澄香の本番の見た目設計は T-023 では2.5次元ですが、この票では写実を試す指定なので、比較のために写実を使います。2.5次元の基準絵候補も別枠に作ります。通常の服・小物は各設定書、背景は青緑とぶつからないマゼンタにします。

```powershell
node tools/sprites/pilot.mjs bases art-src/sprites/pilot-bases.json
node tools/sprites/cli.mjs run --config art-src/sprites/config.json --queue art-src/sprites/pilot-bases.json --live-local --limit 1
# 最初の1枚を確かめてから --limit 1 を外す
```

基準絵は18候補（各候補3案）。オーナーが人物ごとに1枚を選び、`art-src/sprites/selection.json` を作ります。

```json
{
  "pilot-nao": {"base":"art-src/looks/pilot-nao/base_flux_base_1.png","approvedBase":true},
  "pilot-sumika": {"base":"art-src/looks/pilot-sumika/v3_base_flux3_base_2.png","approvedBase":true}
}
```

```powershell
node tools/sprites/pilot.mjs references art-src/sprites/pilot-references.json art-src/sprites/selection.json
node tools/sprites/cli.mjs run --config art-src/sprites/config.json --queue art-src/sprites/pilot-references.json --live-local
```

各モデル・各人物・服4種について、正面・斜め・横・顔寄りを作ります（64枚）。これは比較の80枚とは別の準備です。選定担当が参照を実際に確認したら、選択JSONの各人物に `"approvedReferences":{"flux":true,"flux3":true}` を足し、誰が点検したかも記録します。オーナーによる確認と、任された担当の技術点検を混同しません。設定だけで人物の同一性を判定したことにはしません。

```powershell
node tools/sprites/pilot.mjs variants art-src/sprites/pilot-80.json art-src/sprites/selection.json
node tools/sprites/cli.mjs run --config art-src/sprites/config.json --queue art-src/sprites/pilot-80.json --live-local
node tools/sprites/report.mjs art-src/sprites/pilot-80.json art-src/sprites/pilot-80.json.state.json art-src/sprites/pilot-report.md
```

20枚の内訳は感情10・仕事4・服3・親密3。2人×2モデルで80枚。基準絵・参照の束・80枚の原画像、seed、ワークフロー、重みの版、秒数、サンプル最大VRAM、失敗、DINOの近さ、外枠、背景の割合を残します。主力・予備、基準絵のモデル、大きさ・ステップ・参照の渡し方は、オーナーの一覧確認と数値の両方で決めます。

## 6. 検査と判定

検査は背景色との差から人物の外枠を求め、その領域を DINOv2 で比較します。背景色の一致で近さが高く出るのを軽減しますが、服・構図も近さに影響します。人の目の代わりではありません。端の背景割合・外枠の最大座標差・人物領域の割合を測り、完全重複と dHash の近似重複も見ます。背景の内側に描かれた小物や、手・顔の破綻は取り切れません。

しきい値は空です。まず80枚を `review` とし、各絵柄についてオーナーが同じ人／違う人、構図・背景が可／不可を判定します。誤った採用・誤った不採用を確認してから `thresholds` を埋め、`calibrated:true` にします。1つのしきい値で絵柄をまたげるかも確認します。分ける必要があれば、この票の道具を直してから量産します。

年齢・安全・既存の人物との類似・手と顔は一覧を人が確認します。これらを今回の検査が自動で保証するとは扱いません。

## 7. 量産の準備、停止、再開

T-023 の `content/looks`（100人）とT-024 の `content/sprites.json`（150種）は、T-022をmainへ取り込む間に到着しました。`fields`の項目名は実データに一致。JSONで省略された`outfit`は契約型と同じ`default`として通常服の参照を選びます。`looks`には人物ごとの採用モデル・背景色・服ごとの基準絵と参照4枚を設定します。未選択の人物を黙って描かず、不足を明示して止まります。第1陣は男5・女5、絵柄3種を含む10人を実データから選び、その順で `lookOrder` に番号を入れます。空の場合はファイル名順です。

```powershell
node tools/sprites/cli.mjs plan --config art-src/sprites/config.json --batch 1 --batch-size 10
node tools/sprites/cli.mjs run --config art-src/sprites/config.json --live-local
node tools/sprites/cli.mjs status
```

`art-src/looks/<人物>/<絵の番号>.png` が出力です。試行ごとの原画像と測定JSONも残ります。状態ファイルは待ち行列JSONの後ろに `.state.json`。1枚ずつ保存し、途中の状態を書いたあとで ComfyUI に投入します。同じ待ち行列を再作成して内容が変わった場合は別の状態ファイルを使います。

- 実行役を止める：Ctrl+C。ComfyUI 内の投入済みの1枚はそのままです。
- 再開：同じ `run` を実行。投入済みの1枚は履歴・待ち行列から確認し、重ねて送りません。
- 強制終了でロックだけ残った：`node tools/sprites/cli.mjs unlock --state <状態JSON>`。記録された PID が動いていると解除しません。
- 失敗・検査落ちは、初回＋描き直し3回。4回だめなら `failed` にして次へ進みます。
- 特定の番号を描き直す：`node tools/sprites/cli.mjs retry --state <状態JSON> --keys m001/smile_2,m001/think_2`、そのあと `run`。過去の結果を履歴に残します。
- 結果不明（`uncertain`）：自動で再投入しません。専用 ComfyUI の履歴と画像を照合し、必要なときだけ `retry ... --resolved-uncertain`。履歴が消えたことを、生成失敗の証拠にはしません。

進捗は人物・枚数・失敗・要確認・結果不明を表示します。合格がまだない間は残り時間を出しません。合格が出たあとは記録された待ち時間・再試行込みの秒数から概算します。中断中の時間も壁時計の測定に入るので、15,000枚の正式な見積もりには連続した比較実行だけを使い、基準絵・参照作成・人の確認・検査にかかる時間を別に足します。

## 8. オフラインの確認結果

2026-11-15：Node の17試験、Pillow/NumPy を使う幾何の2試験が合格。別プロセスの強制停止→ロックの PID 確認→再開を実際に行い、偽の ComfyUI に同じ画像を再投入しないことを確認しました。通信切断、履歴消失、4回の失敗、検査落ち、未較正、検査だけの再開、同時起動も確認しています。

```powershell
node --test tools/sprites/pipeline.test.mjs
python tools/sprites/test_inspect.py
corepack pnpm run gate
```

通常の `gate` は ComfyUI・GPU・DINOv2 を要求しません。この票の道具はルートのワークスペース対象外なので、上の専用試験も明示して実行します。これらの合格は、本物のモデルの画像品質・速度・VRAM・ワークフロー互換性を証明しません。

## 9. 完了条件と後続への引き継ぎ

| 条件 | 状態 |
|---|---|
| 専用環境の導入・起動 | 両モデルで生成済み。比較後は専用ComfyUIを停止し、一時アンロードした元のモデルを復元 |
| 基準絵・参照の選択 | 基準絵の選定を委任されN3/S5を選択。参照64枚を生成・技術点検。オーナーが見たとは扱わない |
| 80枚の画像・秒数・近さの数値 | 生成・実測・再検査・委任された最終検品が完了。試用可34、描き直し46 |
| 主力・予備・基準絵の決定 | 2次元差分FLUX 3／写実差分FLUX.2を採用。基準絵と運用検査値も15節で確定 |
| 15,000枚の実測見積もり | 分担案の素の試算は約43.0時間。採用歩留まりで線形換算した計画値は約91.0時間。検品・切り抜き・参照作成等は別。2.5次元は仮定（15節） |
| T-023/T-024 との実データ接続 | 実データ100人×150種を10陣15,000件へオフラインで組み立て確認。画像参照はテスト用の仮指定で、100人の本番参照を選んだ意味ではない（16節） |
| 本物の ComfyUI での受理と停止・再開 | 両モデルの基準絵を生成成功。CLI強制終了後、同じprompt_id・試行数1のまま結果を回収。完了済みも不変 |

試し描きと採用決定は完了。実データ接続と量産は後続の票で行います。


## 10. 既存 ComfyUI の追加確認（2026-11-15）

オーナーから既存環境の確認を依頼され、Eドライブの2環境を読み取りで調べました。既存の設定・重み・ワークフローを変更せず、ComfyUIの起動・生成もしていません。

- 古い環境：`E:\stablediffusion\comfyUI\ComfyUI_windows_portable`。Python 3.11.8、torch 2.3.1+cu121、Transformers 4.41.2。準備したワークフローの必要26ノードのうち7種類の定義がなく、土台に選ばない。
- 新しい環境：`E:\stablediffusion\comfyUI\ComfyUI_windows_portable_qwen21\ComfyUI_windows_portable`。**ComfyUI 0.37.0、Python 3.13.14、torch 2.13.0+cu130、torchvision 0.28.0+cu130、Transformers 5.15.1、NumPy 2.5.2、Pillow 12.3.0**。必要26ノードすべての定義があった。
- 新しい方で、必要ライブラリとAutoImageProcessor/AutoModelのimportが成功。CUDA利用可能判定は真、対応アーキテクチャにsm_86あり。モデルを読み込んだ検証ではない。
- 本体とPythonは約4.18GB。これを別フォルダの土台にコピーする案に変更できる。モデル・作品・user・追加ノードを含む丸ごとコピーはしない。既存環境は更新しない。コピーは未実行。
- **新規ComfyUIアーカイブ約1.96GBの取得を省ける**。上の3・4は新規導入時の控えの手順とし、既存を土台にする場合は同じ専用モデル置き場・入出力・ポートを使う。
- 上記2環境のモデル置き場に、今回の予定の重み・encoder・VAEに一致する候補はなかった。まず主力と検査用のみなら**約16.48GB**、全モデルなら**約66.23GB**の取得。元の68.20GBはComfyUI本体を含む一覧だった。
- 既存のQwen-Image 2.1 UC GGUFは、予定のEdit-2511とは別。既存READMEと[公式ライセンス2条](https://huggingface.co/Qwen/Qwen-Image-2.1/raw/main/LICENSE)は、商用利用に別ライセンスが必要としている。この確認では別契約の有無は未確認。Auroraにそのまま採用しない。
- 8188/8189/8190のAPIは応答なし。調査用Pythonの終了後に既存Qwen用のComfyUIプロセスは確認できなかった。既存の起動・停止はしていない。GPUメモリは約11GB使用中のため、実行前に空きを確認する。

既存ソースの定義があることと、実際にノードが登録されAPIが受理されることは別。専用環境での1枚の試験、モデルの取得・起動の了承、基準絵と参照の選択、80枚の比較は引き続き未完了。


## 11. FLUX 2モデル比較の現状（2026-11-16）

オーナーの直接指示により、比較は **FLUX.2 klein 4B蒸留版BF16（4ステップ）とFLUX 3 Image Klein蒸留版INT8（16ステップ）** に変更。モデル世代だけを切り分ける実験ではなく、12GBのPCで使う構成どうしの比較。速度だけでなく、人物・服・髪の維持、表情の描き分け、背景・構図、失敗と再試行込みの採用枚数を見る。Qwen2511、Animagine、Z-Imageは今回は新規取得しない。

- 固定一覧：`tools/sprites/downloads-flux-comparison.json`。8ファイル、27,165,079,967 bytes（約27.17GB）。VAEは同じSHA-256なので共有し1回だけ取得。重み・encoder・VAEに加え、票で求める特徴比較用のDINOv2を含む。
- FLUX 3の公式配布：[モデルカード](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy)、[ライセンス](https://huggingface.co/black-forest-labs/flux-3-image-klein-comfy/blob/main/LICENSE.md)。モデル本体はFLUX Kommunity License、encoderはApache-2.0。非商用の評価と、条件を満たす利用者の商用出力生成を区別する。関連会社を含む年間換算売上500万米ドル未満、出力の事前レビューまたはフィルターなどの条件がある。商用採用の確定にはオーナーの適合確認を残す。評価画像を本番採用したことにはしない。
- FLUX 3は公式配布が`gated:auto`で、未認証の取得は401。Hugging Faceのログイン画面をChromeに開いた。パスワードやトークンを票・ログに書かない。別の配布から制限を迂回して取得しない。
- FLUX 3の[公式指示](https://huggingface.co/black-forest-labs/flux-3-image-klein)に従い、GPTが構図・見た目・背景・照明を含む詳細な全文指示を事前に準備する。すでに全文指示であれば別の指示文展開モデルを省ける。比較では両モデルへ同じ意味の全文指示を渡す。9Bの指示文展開重みは取得しない。
- 比較ワークフローは`flux`、`flux-base`、`flux3`、`flux3-base`。参照4枚を各0.25MPにして、正・負の両方へ参照潜在を追加。768×1024、1枚ずつ。FLUX 3の公式例のeuler/simple/CFG1/16ステップを使用。拡張・LoRA・パートナーノードなし。
- 基準候補は18枚（2次元・写実・2.5次元 × 2モデル × 各3案）。`pilot.mjs bases`で作成済みなのは待ち行列だけ。オーナーの選択後に参照64枚、比較80枚を作る。基準絵や参照を承認済みと偽って先へ進めない。
- 同じ人物・同じ比較項目はモデル間で同じseedを記録する。ただし異なるモデルで同じノイズや生成過程を保証するものではない。

### 専用環境

場所：`C:\Users\satof\Documents\Codex\2026-11-15\gpt\work\aurora-comfy`。Eドライブの既存環境からPythonだけをコピーし、アプリ本体は公式v0.45.0（commit `989d93d0d968e704c589ce0146bb18c77f6b50cc`）のソースを取得した。元のComfyUI・モデル・作品・設定は変更していない。

実際の版：Python 3.13.14、torch 2.13.0+cu130、Transformers 5.15.1、comfy-kitchen 0.2.41、comfy-aimdo 0.6.0、frontend 1.58.5、workflow-templates 0.11.105、embedded-docs 0.5.16。公式requirementsの不足だけをこのコピー内で更新した。CUDA利用可、ComfyUI APIの版は0.45.0。上記4ワークフローは合計84ノードの登録と入力に不一致なし。重み読み込み・実行成功の証拠とは区別する。

起動はlowvram、CPU VAE、127.0.0.1:8190のみ。入出力、user、モデル参照も専用の場所。外部APIとcustom nodesは無効。生成は未投入で、GPUのモデルはまだ読み込んでいない。停止は専用プロセスだけを対象にし、他のLM Studioやllama-serverを無断で止めない。

### この時点の検査

Node専用17試験と`corepack pnpm run gate`が合格。別プロセスの強制停止・再開を含む。FLUX.2とDINOv2の6ファイルは容量・SHA-256一致。専用ComfyUIの起動とAPIでの入力照合も成功。実画像の人物一貫性、速度、失敗率、しきい値、15,000枚の見積もりは未測定。


## 12. 最初の実画像での確認（2026-11-16）

- オーナーが比較の間だけLM Studioとllama-serverのモデルをアンロードすることを了承。LM Studioのモデルはすでに未ロード。2つのllama-serverは単体モデルの構成でアンロードAPIを使えず、待機中と同一プロセスであることを確認して一時停止した。元の起動引数を鍵を含まないことを確認してローカルの私用作業ファイルへ保存。比較待ちでターンを終える場合は専用ComfyUIのモデルを解放し、これらを復元する。
- **FLUX.2の最初の基準候補9枚**（直・2次元3、澄香・写実3、澄香・2.5次元3）を実際に生成。失敗0。最初は36.263秒、同じ指示文のseed違いは約15.5〜16.5秒、新しい指示文の初回は約25〜26秒。CPUのtext encoderとCPU VAEを使った初期構成で、同じ指示文のキャッシュが効く。表情差分80枚の速度や15,000枚の見積もりに流用しない。
- 原画像・seed・PNG中のワークフロー・試行と秒数を、専用環境の`project/art-src/`へ保存。作業ブランチを片付けても消えない場所にした。比較モデルを限定する待ち行列へ移すときは、入力が一致する完了済みの3枚を引き継ぎ、9枚完了後に元の18候補の状態へ照合して戻した。二重生成なし。
- 出力はまだオーナー未選択の初期候補。澄香の最初の基準指示に端末の抱え方が抜けていたため、次の基準候補では両モデルに同じ端末の指示を足した。既存の候補を後からこの新しい指示で描いたようには扱わず、指示が変わる場合は別の待ち行列・状態にする。2.5次元の候補には2次元寄りのものもあるので、最終的な絵柄は人が確認する。
- 実画像でDINOv2のローカル読み込みと特徴計算が成功。ただし、指定`#ff00ff`と実際のピンク色の差で、背景まで人物領域と数えていた問題を発見。四隅が95%以上同じ近い色であるときだけ、その色で外枠を測るように修正。指定色との最大RGB差が128を超える別の色は黙って採用しない。観測色・指定色との差も検査結果へ記録する。
- この不具合の再現と、無関係な緑の背景を採用しない確認を追加し、幾何の4試験が合格。修正後は最初の画像の人物領域比率が約0.400、端の背景比率が約0.929となった。自分自身との特徴比較は1.0で、別の表情でも同じ人物を保てる証拠とは区別する。通常gateも合格。
- Hugging Faceへのログインは確認済み。FLUX 3の「Agree and access repository」は、FLUX Kommunity Licenseへの同意と登録メール・ユーザー名の共有を伴うため、ブラウザ操作の規則に従って実行直前の了承を依頼中。FLUX 3の取得、参照64枚、差分比較80枚、基準絵の最終選択はまだ。

- 復元確認：専用ComfyUIの待ち行列が空であることを確認して停止。元の2つのllama-serverは同じ引数で再起動し、8089/8092のhealth正常と元のmodel_pathの一致を確認した。次の比較時は現在のプロセスを新しく記録してから一時アンロードする。


## 13. 取得完了と基準候補の実測（2026-11-16）

オーナーがFLUX Kommunity Licenseへの同意とHF登録情報の共有を了承し、公式配布へのアクセス許可を確認した。ブラウザでencoderの保存が止まったため、公式Hugging Face CLIのdevice認可を使用。既定の広い権限は拒否し、`gated-repos`（同意済みの公開制限repoの読み取りのみ）に限定した実際の認可画面を確認して、オーナーの実行直前の了承後に認可した。access tokenは取得プロセス内だけに保持し、refresh tokenも保存せず、取得後にプロセスを終了した。通常のHFログイン情報は書き換えていない。

FLUX 3本体5,827,874,779 bytesとencoder4,858,559,240 bytesが固定revisionとSHA-256に一致。これで一覧8ファイルすべての容量・SHA確認が完了した。取得成功はFLUX 3の本番商用利用条件への適合確認や、人物差分の品質合格を意味しない。

### 現在の生成設定

- `auto-gpu-v1`：ComfyUI 0.45.0、lowvram、text encoderのdeviceは`default`、VAEも自動。CLIPを常時CPUへ置く設定と`--cpu-vae`を外し、必要時に自動退避する。既存のEドライブ環境は変更しない。
- 768×1024、1枚ずつ。FLUX.2は4ステップ、FLUX 3は16ステップ、euler、CFG1。拡張・LoRA・外部APIなし。
- V2の18候補から、直のヘッドホンへ触れる姿勢、澄香の大きな無地の端末、背景の均一さ、2.5次元の筆触を指示に追加し、別のV3待ち行列で18候補を生成した。以前の原画像・指示・測定・状態は保持。
- 最新の一覧はこのチャットの`outputs/aurora-gpt/pilot-preview-v3/`。原画像18枚、直・写実・2.5次元の一覧3枚、seed・SHA・秒数・VRAM・外枠・背景測定を含む`metrics.json`を保存。対応する元画像と状態は専用`project/art-src/`に残る。

| モデル | 基準候補数 | 1枚の秒数の範囲 | 中央値（秒） | サンプル最大の端末VRAM（MiB） | 生成失敗 |
|---|---|---|---|---|---|
| FLUX.2 klein 4B BF16 | 9 | 2.226〜6.556 | 2.269 | 11,518 | 0 |
| FLUX 3 Image Klein INT8 | 9 | 4.364〜6.554 | 4.391 | 11,543 | 0 |

これは基準候補のAPI投入から回収までの壁時計時間。3seedで同じ指示文を使うためtext encodingのキャッシュが効く。GPU常駐済みの測定も含み、VRAMはデスクトップ等を含む端末全体のサンプル最大値。差分80枚の速度や15,000枚の見積もりへ流用しない。画像検査・参照uploadを含めた連続した差分実行を別に測る。

### 画像と再開の確認

- 直のFLUX.2は均一な線のアニメ絵が出やすい。FLUX 3は髪・服の陰影が増える。写実の澄香はFLUX 3の顔・端末・服の見え方がよい候補がある。これは基準絵の見た目の観察で、差分の人物維持を評価した結果ではない。
- FLUX 3は「単色、gradientなし」の指示でも背景のむらが残る。機械の外枠・人物領域比率が背景まで含むことがあるため、それらの値を正しい人体の外枠として採用しない。切り抜きで救えるかはT-018の範囲。現時点で背景を合格にしていない。
- おすすめの基準候補は直N3（FLUX.2）、澄香S5（FLUX 3）。背景優先なら澄香S3（FLUX.2）。**まだ選択・承認済みではない。** 仕様の「ここだけは人が選ぶ」に従い、選択後に`selection.json`を作る。
- V2の直3番を作画中、prompt_id保存後に専用CLIだけを強制終了。ロックのPIDが停止済みであることを確認して解除し、同じprompt_id・試行数1のまま結果を回収した。既存の完了記録は不変。ComfyUI自体は停止していない。レシートをローカル作業ファイルに保存した。
- 起動完了前の接続拒否は`uncertain`に保留された。元の試行IDがComfyUIの履歴・待ち行列にないことを照合し、明示的に戻した再試行だけが成功。以前の試行記録も`previousRuns`に残す。生成エラーと起動前の接続エラーを分ける。

### 同梱ソフトの補足確認

2026-11-16、実際のdist-infoと公式の版付きLICENSEを確認。comfy-kitchen 0.2.41は[Apache-2.0](https://raw.githubusercontent.com/Comfy-Org/comfy-kitchen/v0.2.41/LICENSE)、comfy-aimdo 0.6.0は[GPL-3.0](https://raw.githubusercontent.com/Comfy-Org/comfy-aimdo/v0.6.0/LICENSE)、frontend 1.58.5は[GPL-3.0](https://raw.githubusercontent.com/Comfy-Org/ComfyUI_frontend/v1.58.5/LICENSE)。作画用の内部利用とソフト自体の再配布条件を区別する。Python環境は成果物ZIPへ入れない。Torch/NumPyの同梱コードはdist-infoの複合License-Expression、PillowはMIT-CMU、TransformersはApache-2.0、torchvisionは同梱BSD表記を保持する。

基準絵の選択待ちで専用ComfyUIの空の待ち行列を確認して停止し、元の2つのllama-serverを同一引数で復元した。8089/8092のhealth正常と元のmodel_pathの一致を確認済み。LM Studioは未ロードのまま変更なし。

残りは、基準絵の選択、参照64枚の生成と確認、80差分の実測とDINO判定、しきい値・採用モデル・15,000枚見積もり。ここまで完了するまで票は`in_progress`のまま、mainへ取り込まない。


## 14. 80枚の比較結果と残る最終判断（2026-11-16）

| 人物・絵柄 | モデル | 候補 | 要確認 | 描き直し | 明瞭な余分な腕 | 平均生成待ち | 平均準備・検査込み |
|---|---|---:|---:|---:|---:|---:|---:|
| 直・2次元 | FLUX.2 klein 4B | 9 | 4 | 7 | 6 | 8.95秒 | 10.07秒 |
| 直・2次元 | FLUX 3 Image Klein | 9 | 7 | 4 | 0 | 10.49秒 | 10.87秒 |
| 澄香・写実 | FLUX.2 klein 4B | 11 | 5 | 4 | 0 | 8.60秒 | 9.03秒 |
| 澄香・写実 | FLUX 3 Image Klein | 5 | 8 | 7 | 0 | 10.59秒 | 11.01秒 |

「候補」は、顔・人体・指定の大筋を試用できそうと見たもの。「要確認」は表情の読みやすさ、静止画での動作、手や服の細部の判断を残すもの。「描き直し」は明瞭な腕の異常、指定した表情やしぐさの不足。指の一本一本や権利を保証する判定ではない。機械的な生成エラーは両モデルとも0件。

### 絵を見る

![代表例](C:/Users/satof/Documents/Codex/2026-11-15/gpt/outputs/aurora-gpt/comparison-v5/comparison-overview.png)

- [直・FLUX.2の20枚](C:/Users/satof/Documents/Codex/2026-11-15/gpt/outputs/aurora-gpt/comparison-v5/pilot-nao-flux.png)
- [直・FLUX 3の20枚](C:/Users/satof/Documents/Codex/2026-11-15/gpt/outputs/aurora-gpt/comparison-v5/pilot-nao-flux3.png)
- [澄香・FLUX.2の20枚](C:/Users/satof/Documents/Codex/2026-11-15/gpt/outputs/aurora-gpt/comparison-v5/pilot-sumika-flux.png)
- [澄香・FLUX 3の20枚](C:/Users/satof/Documents/Codex/2026-11-15/gpt/outputs/aurora-gpt/comparison-v5/pilot-sumika-flux3.png)
- [1枚ごとの判定理由と補正後の数値](C:/Users/satof/Documents/Codex/2026-11-15/gpt/outputs/aurora-gpt/comparison-v5/final-metrics.csv)
- [判定・採用案のJSON](C:/Users/satof/Documents/Codex/2026-11-15/gpt/outputs/aurora-gpt/comparison-v5/technical-review.json)

一覧の「近さ」は初回検査の服ごとの正面参照とのDINO値。最終の補正後の値はCSVの`referenceSimilarityV3`、元の基準絵との値は`chosenBaseSimilarityV3`。元の基準絵との値は服を変えると大きく下がるため、人物の合否を1つの数字で決めない。

## 主力・予備・基準絵の提案

| 用途 | 主力案 | 予備案・理由 |
|---|---|---|
| 2次元の差分 | FLUX 3 INT8 | FLUX.2。FLUX.2では余分な腕が6/20枚、FLUX 3では0/20枚だった。FLUX 3にも驚き・落ち込みの表情が弱い例がある |
| 写実の差分 | FLUX.2 4B BF16 | FLUX 3。FLUX.2のほうが考える目線や手の変更が出る。FLUX 3は穏やかな参照を残しすぎる場合がある |
| 2次元の基準絵 | FLUX.2（選んだ直N3） | FLUX 3。線の統一感を優先 |
| 写実の基準絵 | FLUX 3（選んだ澄香S5） | FLUX.2。自然な顔と服を優先。FLUX 3の売上条件はオーナー確認済み。画像の採否は最終確認待ち |
| 2.5次元の基準絵 | FLUX 3 | FLUX.2は2次元寄りの候補も多い。筆触を明記した基準候補だけの判断で、2.5次元の20差分は未測定 |

基準絵はオーナーが選定を委任したためGPT-6がN3/S5を選んだ。参照64枚は両モデルで生成・点検。座った参照や指定した服を保てない参照を除外し、選んだ同じ4視点を両モデルへ渡した。同じ比較項目は指示・seedも一致。最終の画像採否までオーナーが確認したとは扱わない。

## 速度と15,000枚の試算

| モデル | 速度集計の枚数 | 平均生成待ち秒 | 平均準備・検査込み秒 | サンプル最大端末VRAM MiB | 15,000枚の素の試算 | 描き直し30%の仮定 |
|---|---:|---:|---:|---:|---:|---:|
| FLUX.2 klein 4B | 40 | 8.779 | 9.551 | 11,803 | 39.8時間 | 51.7時間 |
| FLUX 3 Image Klein | 39 | 10.545 | 10.941 | 11,793 | 45.6時間 | 59.3時間 |

RTX3080Ti 12GB、RAM64GB、768×1024、参照4枚を各0.25MP。FLUX.2はBF16・4step、FLUX 3はINT8・16step。text encoderはGPU自動退避、VAE自動、ComfyUI0.45.0、1枚ずつ。世代だけを切り分ける実験ではなく、この12GB環境で実用にする構成どうしの比較。

Windowsの一時ロックで実行役が1回止まった。保存処理を修正し、同じprompt_idから再開。N3-10は画像比較には含め、復旧の待ちを含むため速度集計から除外した。初回4枚と残りの複数区間で実行したので、80枚を最初から最後まで一度も止まらず走ったとは扱わない。OS実行時間は中断区間277.523秒、再開区間495.460秒。表は各画像の準備・生成待ち・初回検査の計上時間で、保存や進捗表示の小さな費用は別。

仮に2次元40%と2.5次元30%をFLUX 3、写実30%をFLUX.2で回すと、今回の人物別の秒数から**約43.0時間、描き直し30%を足す仮定で約55.9時間**。2.5次元にも2次元と同じ秒数を当てる仮定を含む。描き直し率30%は実測した再試行率ではない。顔の弱さなど系統的な失敗がseed変更だけで直るかは測っていない。基準絵・参照の作成、切り抜き（T-018）、人の確認、100人それぞれの差は別に必要。

## 検査で直したことと、判定の限界

- 最初のRGBだけの検査では41/80枚で背景まで人物と数えた。想定した色系統から人物領域を測り、孤立した粒を除いた外枠と、背景色のばらつきを分けた。同じ80 PNGを変えずに再検査し、全80枚で人物領域を測れた。元画像のSHA-256は一致。背景画素のRGB95〜5パーセンタイル差は最大23（8bit）で、仮の上限30内。指定したRGB値そのものに一致する意味ではない。
- 補正後のDINO値は、服ごとの正面参照と、初めに選んだ基準絵の両方について保存した。服の変化・腕の位置・構図も数字に影響する。高い値でも腕が余ったり表情が変わらなかったりする。
- 数値ゲート案を仮に当てると、FLUX.2は36/40、FLUX 3は38/40を通す一方、目視で描き直しとした画像も通る。**数値合格を最終合格の代わりにしない。**
- しきい値案：同じ服の参照との近さ0.70以上、外枠差0.20以下、端の単色割合0.88以上、人物割合0.20〜0.65、背景のばらつき30以下。近似dHashは同じ姿勢の別表情も似てしまうので自動拒否を無効（-1）、完全なバイト重複は拒否。まだ`calibrated:false`で、オーナーの最終判定と別人の対照画像を使う検証は未完了。
- CPU検査はモデルを毎回読むと約12.74秒だった。再利用で同じ画像の数字を完全に保ったまま2枚目以降0.31秒前後に短縮。最終の人物領域補正を含む再検査は温まった1比較あたり平均約0.51秒（本番の秒数へ混ぜず、別に記録）。

## 使い方と残る確認

実行役・状態・原画像は専用`work/aurora-comfy/project/art-src/`に保持。mainの`content/looks`と`content/sprites.json`は2026-11-16の再確認でも未配置で、実データ接続は待ち。15,000枚の本番量産は今回していない。

通常のNode25試験、画像の幾何9試験を確認。根のgateも合格。元の2つのllama-serverは同一引数で復元し、両方のhealthと元のmodel_path一致を確認済み。LM Studioの設定は変えていない。ComfyUIの既存環境も変更していない。

FLUX 3の無料商用利用の売上条件について、2026-11-16にオーナーが適合を確認した。実際の売上額は記録していない。[公式説明](https://bfl.ai/blog/flux-3-image-klein)と取得時に同意したライセンスの条件に従う。残りはタスク票が求める一覧の最終判断と、しきい値・採用案の確定。売上条件の確認を、画像の最終採用や全利用条件の無条件な適合証明とは扱わない。


## 15. 委任された最終検品と採用決定（2026-11-16）

オーナーから「残りも全部任せる」と明示され、GPT-6が最終検品、モデル選定、検査基準の決定を担当した。オーナー本人が80枚を目視したとは記録しない。売上条件の適合確認も受領済み。T-022の試し描き・道具・採用方針の決定を完了とする。

判定を保留していた画像は採用せず、今回は描き直しに回した。80枚すべてを採用済みと扱わない。原画像・試行・秒数・SHAは変えず、最終判定を別のmanifestとして保存する。

| 人物 | モデル | 試用可 | 描き直し |
|---|---|---:|---:|
| 直・2次元 | FLUX.2 | 9 | 11 |
| 直・2次元 | FLUX 3 | 9 | 11 |
| 澄香・写実 | FLUX.2 | 11 | 9 |
| 澄香・写実 | FLUX 3 | 5 | 15 |

合計34枚を試用可、46枚を描き直しに確定。試用可は別工程の切り抜きへ進める候補であり、全指・権利・年齢の自動保証や公開済みを意味しない。数字のゲートで落ちたが目視では使える例は、手動判断として区別して残した。

### 採用した設定

- 2次元差分：FLUX 3 INT8を主力、FLUX.2を予備。写実差分：FLUX.2 4B BF16を主力、FLUX 3を予備。
- 基準絵：2次元FLUX.2、写実・2.5次元FLUX 3。2.5次元の差分品質は未測定で、T-014の最初の小さな陣で確認する。
- 768×1024、1枚ずつ。FLUX.2は4step、FLUX 3は16step、euler/CFG1。参照束の生成は基準絵1枚、差分には選んだ4視点（各0.25MP）。マゼンタ系背景を使い、実際の観測色も記録する。人物の色とぶつかる場合は背景色を変えて再較正する。
- 検査値：同じ服の正面参照との近さ0.70以上、外枠差0.20以下、端の単色割合0.88以上、人物割合0.20〜0.65、背景のばらつき30以下。完全な画像重複は拒否し、近似dHashの自動拒否は-1で無効とする。
- この数値は2人の実測から決めた運用の初期値。別人判定器や手の検査器として妥当性を証明した値ではない。機械の`done`は数値検査の通過で、素材の最終採用とは別。数値通過後にも一覧を検品する。

`tools/sprites/presets/rtx3080ti-pilot.json`に採用したしきい値を保存した。通常の`config.example.json`は別の人物・環境での誤採用を避けるため未較正のままにする。今回の専用環境には採用値を反映する。新たな画像生成は開始しない。

### 見積もりの確定

実際の生成・準備・初回検査の秒数だけなら分担案で約43.0時間／15,000枚。これは描き直しを除く。今回、曖昧な画像を採用しなかった歩留まり（2次元9/20、写実11/20）で換算すると、**約91.0時間**になる。この安全側の試算を計画値に採用する。

2.5次元30%には2次元と同じ時間・歩留まりを仮置きした。繰り返し描けば同じ割合で直ることを測った数字ではなく、初回試用の線形換算。基準絵・参照作成、T-018の切り抜き、人や担当者の検品、100人への広がりは別に必要。以前の「描き直し30%で約56時間」は仮定した比較用の値として残し、本番の計画値には使わない。

### 引き継ぐもの

採用決定、80枚の判定、数値、停止再開・実ロック復旧の証拠と原画像を保持した。最終manifestは`final-review.json`と`pilot-acceptance-manifest.json`、採用モデルと設定は`model-selection.json`。T-014の15,000枚生成、T-018の切り抜き、まだ届いていないT-023/T-024の実データ接続は今回の完了範囲に含めない。


最終検査：Nodeの専用25試験、画像幾何9試験、根のgate（型・タスク票・空白等）が合格。専用の埋め込みPythonは隣のモジュールを自動で探索しないため、幾何試験はsys.pathへ試験のフォルダを明示して実行した。ネットワーク・GPUを使わない検査。


## 16. 到着した実データへの接続（2026-11-16）

mainへ取り込む間にT-023/T-024も到着したため、実データの接続を追加で確認した。`outfit`を省略した135種を`default`、明示された15種を`formal`・`sport`・`off`として読める。null・空文字・パスのような値は拒否する。

設定の`looks.<人物>.outfits`には`default`・`formal`・`sport`・`off`を用意する。各服に`reference`（その服の正面）と`references`（正面・斜め・横・顔寄りの4枚）を指定する。服ちがいで通常服の見た目文が衝突するときは、服ごとの`appearancePrompt`に、髪・目・体つきを保ってその服を着た完全な見た目文を指定する。これがある服では人物JSONの通常服の`prompt`を置き換える。表情・絵柄・共通の構図は引き続き付く。省略時は元の見た目文を使う。

100人×150種を10陣・計15,000件へ重複なく組み立てるオフライン試験を追加した。ここで指定した参照パスは明示的なテスト用で、画像を作成・自動承認していない。参照ファイルが無い状態では実行前の検査で止まり、`looks`が空の本来の設定でも計画を拒む。本番の100人の基準絵・服ごとの参照選びはT-014の開始時に必要。量産や追加のGPU生成は行っていない。

前節までの「実データ未配置／到着待ち」は各時点の記録で、この節が最新。数値フィルターの較正範囲は引き続き比較した2人に限られる。

**服ちがいの見た目文を、人物データから読む（T-031、2026-11-19）。** 人物JSONに `outfits.formal`・`outfits.sport`・`outfits.off`（それぞれ服の説明 `design` と、指示文 `prompt`）があれば、服ちがいの絵の指示文に、通常の `prompt` のかわりにそれを使う。項目名は設定の `fields.lookOutfits`（既定 `outfits`）。設定の `appearancePrompt` があれば、そちらを優先する。服ちがいの `prompt` は、通常の `prompt` の最初の4文（体つき・顔立ち・髪・目）を一字一句同じにして始める決まりで、`content.test.ts` が確かめる。100人ぶんは T-032 が書く。設定には、服ごとの参照画像（`reference`、`references`）だけを書けばよい。
