import type { ToolCall, UserId } from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";
import { ownerOf, questionLimits, questionTool, type StaffPersona } from "./persona.ts";
import type { QuestionRow, RunRow } from "./records.ts";
import { charCount } from "./request.ts";
import { readArgs, type ToolResult } from "./tools.ts";

// 社員の質問（T-099）。分かれ道で1回だけ聞き、答え（なければおすすめ）を道具の返事にして社員に返す。
// 1作品に1回まで（staff_questions の一意の索引でも守る）。内容は調べない。

const QuestionArgs = z.object({ question: z.string(), choices: z.array(z.string()), recommended: z.string() });

/** 質問の道具の失敗の返事。 */
const fail = (content: string): ToolResult => ({ tool: questionTool, ok: false, content });

/** 2回目の質問への返事。 */
export const askedBefore = "この作品では、もう聞きました。おすすめで決めて進めてください。";

/** 引数を読む。決まりに合わなければ、モデルに返す理由を返す。前後の空白は取る。 */
export function readQuestion(call: ToolCall) {
  const read = readArgs(QuestionArgs, call.arguments);
  if (!read.ok) return read.reason;
  const question = read.value.question.trim();
  const choices = read.value.choices.map((choice) => choice.trim());
  const recommended = read.value.recommended.trim();
  const { choicesMin, choicesMax } = questionLimits;
  if (question === "" || charCount(question) > questionLimits.question) {
    return `question は1〜${questionLimits.question}字にしてください。`;
  }
  if (choices.length < choicesMin || choices.length > choicesMax) {
    return `choices は${choicesMin}〜${choicesMax}つにしてください。`;
  }
  if (choices.some((choice) => choice === "" || charCount(choice) > questionLimits.choice)) {
    return `選択肢は、それぞれ1〜${questionLimits.choice}字にしてください。`;
  }
  if (new Set(choices).size !== choices.length) return "選択肢が重なっています。違う選択肢にしてください。";
  if (!choices.includes(recommended)) return "recommended は、choices の1つと同じ文にしてください。";
  return { question, choices, recommended };
}

/**
 * 聞く。この作品で聞き済みなら、失敗の返事を返す。聞けたら asked（答えか期限まで、頼みは次へ進まない）。
 * 呼び出し側が、頼みの行を押さえたトランザクションで呼ぶ。
 */
export async function askQuestion(
  tx: Queryable,
  ask: { userId: UserId; run: RunRow; reply: number; index: number; call: ToolCall; at: string; expiresAt: Date },
): Promise<ToolResult | "asked"> {
  const read = readQuestion(ask.call);
  if (typeof read === "string") return fail(read);
  const inserted = await tx.query(
    `insert into staff_questions
       (user_id, run_id, work_id, reply_to, call_index, question, choices, recommended, asked_at, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     on conflict (user_id, work_id) do nothing returning 1`,
    [
      ask.userId,
      ask.run.id,
      ask.run.workId,
      ask.reply,
      ask.index,
      read.question,
      JSON.stringify(read.choices),
      read.recommended,
      ask.at,
      ask.expiresAt.toISOString(),
    ],
  );
  return inserted.length > 0 ? "asked" : fail(askedBefore);
}

/** 答えを、社員に返す道具の返事にする。おまかせと時間切れは、おすすめで進めてもらう。 */
export function questionAnswer(
  question: Pick<QuestionRow, "answer" | "answeredBy" | "recommended">,
  persona: StaffPersona,
): ToolResult {
  const owner = ownerOf(persona);
  const content =
    question.answeredBy === "owner"
      ? `${owner}の答え：${question.answer ?? question.recommended}`
      : question.answeredBy === "omakase"
        ? `${owner}は「おまかせ」と答えました。おすすめの「${question.recommended}」で進めてください。`
        : `${owner}から答えがありませんでした。おすすめの「${question.recommended}」で進めてください。`;
  return { tool: questionTool, ok: true, content };
}
