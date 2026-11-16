---
id: T-030
title: 社員の最初の5分の台詞は、型によらず文字だけ（T-025 の前の直し）
model: opus
wave: 1
status: pending
deps: [T-029]
owns: [packages/contracts/src/content.test.ts, tasks/T-025-personalities.md]
---

## 目的

T-029 の試験は、「声を録らない台詞」を、`{call}`・`{self}` を含む台詞と、巧（`craftsman`）の台詞だけにしていた。率いる側の台本（`content/fronts/ceo/first-session/script.md` の0と5）では、最初の社員の台詞は文字だけ。T-025 で社員の型（chatty、careful、dreamer、rival、mellow）の3行を足すと、試験がその台詞に声を求めてしまう。T-025 を DeepSeek に渡す前に直す。

## やること

1. `content.test.ts`：声を録らない台詞を、「`{call}`・`{self}` を含む台詞」と「社員（役が `staff`）の台詞」にする。
2. T-025 の票：社員の3行は、巧と同じ番号の付け方（`<型>_arrive`、`<型>_start`、`<型>_done`）、同じ場面で、文字だけ（`voiced` を書かない）と書く。

## 出来上がりの条件

- 社員の型の台詞に `voiced` がなくても、試験が通る。社員の台詞に `voiced: true` を書くと落ちる。
- `corepack pnpm run gate` が通る。

## 確かめ方

```powershell
corepack pnpm run gate
```

## 報告
