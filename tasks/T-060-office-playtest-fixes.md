---
id: T-060
title: 試用で見つかったADVと箱庭の表示と導線を直す
model: gpt
wave: 2
status: in_progress
deps: [T-033, T-059]
owns: [apps/server/src/projects/**, apps/web/src/app/AppRoutes.tsx, apps/web/src/diorama/**, apps/web/src/features/office/**, apps/web/src/features/story/**, apps/web/src/stage/**, apps/web/src/lab/launch-cast.ts, content/recipes/prompts/quiz/**, docs/setup/local.md]
---

## 読むもの

docs/02-oshi.md の3、docs/03-ceo.md の3〜5、docs/04-town-and-market.md の2と5、docs/08-quality-bar.md、T-033、T-059。

## 出来上がりの条件

- ADVの初版人物を表示中に、異なる構図の瞬き絵に切り替わらない。入力・作品棚は背景と分かれて操作できる。
- 箱庭で選んだ秘書の顔と名前が台詞に出る。分身と秘書を画面上で見分けられる。
- 制作中は重ねて始めない。完成後は作品を開く操作、発表後はゲームセンターに行く操作を主にする。発表してからも別の仕事を頼める。
- ゲームセンターで発表済みの診断を見つけて遊べる。未発表や取り下げ済みの作品を他の利用者には配信しない。
- 試用の診断は複数の回答が結果に影響し、対応するテーマの依頼で設問と結果が変わる。実生成の指示もこの水準に合わせる。

## 報告
