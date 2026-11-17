# 共通の見た目と部品

`src/ui/index.ts`から取り込みます。色・余白・角・文字・動きは`tokens/index.css`のCSS変数だけを使います。入口は`oshi`（温かい紙色と葡萄色）、`ceo`（深い青緑と真鍮色）。文字は16px、台詞は18px以上です。人物の主の色は`Screen`の`accent`で装飾用に渡せます。文字色にはそのまま使いません。

```tsx
import { Screen, Button, DialogueWindow, FeedbackProvider } from "../../ui/index.ts";

<FeedbackProvider vibration={true} sound={false}>
  <Screen
    theme="oshi"
    accent="#2a9d8f"
    header={<h1>直の部屋</h1>}
    footer={
      <Button variant="primary" onClick={next}>
        次へ
      </Button>
    }
  >
    <DialogueWindow name="直" text="続きを聞いてほしい。" />
  </Screen>
</FeedbackProvider>;
```

`Screen`は上下と中央を分け、中央を縮められる一画面の枠です。主ボタンはfooterに1つだけ置きます。画面に入りきらない内容は下へ積まず`BottomSheet`へ置いてください。画面全体はスクロールしません。層の中の長い記録だけはスクロールできます。安全領域は枠で避けます。

## ボタンと下から開く層

`Button`は`primary`、`secondary`（既定）、`round`。丸いボタンには`aria-label`を必ず付けます。押した瞬間に沈みます。`disabled`中の操作は通知しません。

```tsx
<Button variant="round" aria-label="記録を開く" onClick={() => setOpen(true)}>☷</Button>
<BottomSheet open={open} title="これまでの記録" onClose={() => setOpen(false)}>
  <p>ここに記録を並べます。</p>
</BottomSheet>
```

層はEscape、背景、閉じるボタン、上の取っ手を60pxより大きく下げる操作で閉じます。開く前の焦点へ戻り、Tabの焦点は層の中に留まります。層を使う部品も`Screen`の中に置き、配色を引き継いでください。

## 会話・作品・提案

```tsx
<DialogueWindow name="澄香" text="絵ができました。"
  portrait={{ src: "/assets/looks/f021/neutral_2.webp", alt: "澄香" }}
  portraitMode="standing" />
<WorkCard title="雨あがりの、つづき" cover={coverUrl}
  human={3} residents={12} onOpen={openWork} />
<ProposalPicker proposals={threeProposals} selected={selectedId} onSelect={choose} />
```

顔絵は`portraitMode="face"`（既定）、立ち絵は`standing`で枠からはみ出します。画像なしでも使えます。台詞を一字ずつ出す進行はT-006が担当し、この部品は渡された文字を出すだけです。

作品の人とAI住民の数字は混ぜずに表示します。提案は`{id,title,description,recommended?}`の配列。3枚を渡し、おすすめを明記します。「おまかせ」は`onSelect("auto")`を呼びます。部品は実行や業務の判断をしません。

## 残高と購入前の確認

```tsx
<Balance milliEnergy={12500} coins={1280} />
<PurchaseConfirm open={confirmOpen} onClose={cancel} onConfirm={submit}
  item="ポストカード" unitPriceYen={120} quantity={2}
  monthlyTotalYen={480} monthlyLimitYen={10000} pending={isSubmitting} />
```

エネルギーはミリ単位、コインは整数です。数字の増減はCSSの時間の値に合わせて補間し、動きを減らす設定では直ちに切り替えます。

確認には単価、個数、合計、今月の合計、上限が出ます。安全な非負整数で金額を渡してください。個数は1以上。上限超過と`pending`では送信を止めます。`onConfirm`は確認ボタンを押したときだけ呼びます。サーバー側の購入検査や冪等性の代わりにはしません。画面側は購入を直接呼ばず、必ずこの確認を先に通してください。

## 知らせ、読み込み、さわり心地

```tsx
<Notice kind="warning">作るには、エネルギーがあと2必要です。</Notice>
<Loading label="次の景色を準備しています" />
```

通信が切れても舞台は外さず、上へ`Notice`を重ねます。真っ白な待ち画面へ切り替えません。`onDismiss`で閉じる操作を付けられます。

`FeedbackProvider`の`vibration`と`sound`は利用者が変える値です。振動非対応なら何もしません。`onSound(kind)`が音源への接続口。`createTapSound()`は見本の小さな音を作ります。AudioContextは最初の押下まで作りません。画面を外すときは`dispose()`を呼んでください。`useFeedback()`は部品以外の押下にも使えます。

## 検査と画像

通常の`gate`はブラウザや通信を使いません。部品の表示・操作、購入の上限、色の比（文字と実際に使う面が4.5:1以上）、CSS検査規則を単体試験で確かめます。ESLintにCSS processorを接続し、`ui`、`stage`、`diorama`、`lab`で色・文字・角・影・時間・余白の直書きを拒否します。レイアウトの幅・高さ、絵の中の色は別です。新しい値はtokensへ追加してください。

```powershell
corepack pnpm --filter @aurora/web test:visual:ui
```

Chromeを隔離したプロファイルで起動してローカルの試しの部屋だけを検査します。6画面サイズ（360×640、390×844、430×932、640×360、932×430、1280×800）と両配色で全ての見本・確認・層の操作を検査します。`__screenshots__/ui-oshi-mobile.png`と`ui-ceo-mobile.png`がレビューした基準画像です。変更した場合は`--update-snapshots`で作り直し、画像を目で確かめてから取り込みます。画面サイズの模擬検査をAndroid実機の性能測定とは扱いません。

追加した開発依存は`@playwright/test`（Apache-2.0）。票で求める画像とブラウザでの操作検査のためです。[公式の画像比較](https://playwright.dev/docs/test-snapshots)、[ライセンス](https://github.com/microsoft/playwright/blob/main/LICENSE)を2026-11-17に確認。実装の依存は増やしていません。

層の焦点は標準の`dialog.showModal()`で管理します。音声・動画の標準操作やiframeの中にもTabで進め、背景の操作はブラウザが止めます。独自の「最後のボタン」判定は使いません。これは音声内の複数の操作を飛ばさないためです。実ブラウザの回帰試験で、音声内の複数回のTab、iframe内のボタン、Escapeと焦点の復帰を確かめています。
