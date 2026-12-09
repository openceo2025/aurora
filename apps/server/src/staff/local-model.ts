import type { TextMessage, TextPort, TextRequest } from "@aurora/contracts";
import { questionTool, staffMarker } from "./persona.ts";
import { askHeading, cut } from "./request.ts";

/** 発言の文（文の部品のときは空）。 */
const textOf = (message: TextMessage | undefined) => (typeof message?.content === "string" ? message.content : "");

/** 今回の頼み（最初の発言の、見出しより後ろ）。 */
function askOf(input: TextRequest) {
  const text = textOf(input.messages.find(({ role }) => role === "user"));
  return text.slice(text.lastIndexOf(askHeading) + askHeading.length).trim() || "頼み";
}

/** 作業中に届いたひとこと（最初の発言より後ろの、利用者の発言の本文。T-099）。 */
function saidOf(input: TextRequest) {
  return input.messages
    .filter(({ role }, index) => role === "user" && index > 0)
    .map((message) => {
      const text = textOf(message);
      return text.slice(text.indexOf("\n\n") + 2).trim();
    })
    .filter(Boolean);
}

/** 模擬の社員の質問。おすすめは1つ目。 */
const mockQuestion = {
  question: "雰囲気はどれにしますか？",
  choices: ["明るく", "落ち着いて", "にぎやかに"],
  recommended: "明るく",
};

/** 質問の答え（道具の返事から読む）。聞いていなければ undefined。聞けなかったときは、おすすめ。 */
function answerOf(input: TextRequest) {
  const asked = input.messages
    .flatMap((message) => (message.role === "assistant" ? (message.toolCalls ?? []) : []))
    .find(({ name }) => name === questionTool);
  if (!asked) return undefined;
  const reply = input.messages.find((message) => message.role === "tool" && message.toolCallId === asked.id);
  const text = textOf(reply);
  const own = /の答え：(.+)$/su.exec(text)?.[1]?.trim();
  return own || /おすすめの「(.+?)」/u.exec(text)?.[1] || mockQuestion.recommended;
}

/** パスに使えない字（区切りと制御文字）。 */
// eslint-disable-next-line no-control-regex -- パスに使えない制御文字を見つけるための正規表現。
const unusable = /[\\/\u0000-\u001f\u007f]/gu;

/** 頼みの1行目から、ファイルの名前を作る（パスに使えない字は ・ にする）。 */
function fileName(ask: string) {
  const base = cut(ask.split("\n")[0] ?? ask, 20)
    .replace(unusable, "・")
    .trim();
  return `${base === "" || base === "." || base === ".." ? "文書" : base}.md`;
}

/** 待つ。止められていれば待たない。 */
function wait(ms: number, signal?: { aborted: boolean }) {
  return ms > 0 && !signal?.aborted ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

/**
 * 外部のAIを呼ばない、模擬の社員。社員の仕事（指示に staffMarker があり、道具を渡された依頼）にだけ、
 * 決まった順で答える：（頼みに「？」があれば、1回だけ聞く →）一覧を見る → 書く → 読み直す → 1か所直す → 報告する。
 * どの道具にも、いま何をするかの一言を添える。答えと、作業中に届いたひとことは、ファイルと報告に入れる（T-099）。
 * 何手目かは、依頼の中の社員の返事の数で決める。ほかの依頼は、次の部品にそのまま渡す。
 * delayMs は1回の呼び出しで待つ時間（ローカルの試用で、途中を見て、口を挟み、止められるように）。試験では待たない。
 */
export function localStaffModel(next?: TextPort, costMicroUsd = 0, delayMs = 0): TextPort {
  return {
    async *stream(input, context) {
      if (!input.system.includes(staffMarker) || !input.tools?.length) {
        if (!next) throw new Error("社員の仕事だけを受け持つ、模擬の社員です。");
        yield* next.stream(input, context);
        return;
      }
      await wait(delayMs, context.signal);
      const ask = askOf(input);
      const said = saidOf(input);
      const answer = answerOf(input);
      const path = fileName(ask);
      const usage = { costMicroUsd };
      const done = input.messages.filter(({ role }) => role === "assistant").length;
      const call = (thought: string, name: string, args: object) => ({
        thought,
        call: { id: `call_${done + 1}`, name, arguments: JSON.stringify(args) },
      });
      const draft = [
        `# ${cut(ask, 40)}`,
        "",
        ask,
        ...(answer ? ["", `雰囲気：${answer}`] : []),
        ...(said.length > 0 ? ["", `いただいたひとこと：${said.join("／")}`] : []),
        "",
        "（下書き）",
        "",
      ].join("\n");
      const steps = [
        ...(/[？?]/u.test(ask) ? [call("雰囲気を決める前に、1つだけ聞きます。", questionTool, mockQuestion)] : []),
        call("まず、作業場のファイルを見ます。", "list_files", {}),
        call(`「${path}」を書きます。`, "write_file", { path, content: draft }),
        call("書いたものを読み直します。", "read_file", { path }),
        call("言い回しを1か所直します。", "edit_file", {
          path,
          old_text: "（下書き）",
          new_text: "（読み直して整えました）",
        }),
      ];
      const step = steps[done];
      if (step) {
        yield { type: "done", text: step.thought, usage, toolCalls: [step.call] };
        return;
      }
      const latest = said.at(-1);
      const report = [
        `${path} に「${cut(ask, 40)}」を書き、読み直して1か所直しました。`,
        ...(answer ? [`雰囲気は「${answer}」にしました。`] : []),
        ...(latest ? [`途中でいただいた「${cut(latest, 40)}」も受け取りました。`] : []),
      ].join("");
      yield { type: "delta", text: report };
      yield { type: "done", text: report, usage };
    },
  };
}
