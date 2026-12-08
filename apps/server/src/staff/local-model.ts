import type { TextPort, TextRequest } from "@aurora/contracts";
import { staffMarker } from "./persona.ts";
import { askHeading, cut } from "./request.ts";

/** 今回の頼み（最初の発言の、見出しより後ろ）。 */
function askOf(input: TextRequest) {
  const first = input.messages.find(({ role }) => role === "user")?.content;
  const text = typeof first === "string" ? first : "";
  return text.slice(text.lastIndexOf(askHeading) + askHeading.length).trim() || "頼み";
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

/**
 * 外部のAIを呼ばない、模擬の社員。社員の仕事（指示に staffMarker があり、道具を渡された依頼）にだけ、
 * 決まった順で答える：一覧を見る → 書く → 読み直す → 1か所直す → 報告する。
 * 何手目かは、依頼の中の社員の返事の数で決める。ほかの依頼は、次の部品にそのまま渡す。
 * 試験と、あとの試しの部屋で使う。
 */
export function localStaffModel(next?: TextPort, costMicroUsd = 0): TextPort {
  return {
    async *stream(input, context) {
      if (!input.system.includes(staffMarker) || !input.tools?.length) {
        if (!next) throw new Error("社員の仕事だけを受け持つ、模擬の社員です。");
        yield* next.stream(input, context);
        return;
      }
      const ask = askOf(input);
      const path = fileName(ask);
      const usage = { costMicroUsd };
      const done = input.messages.filter(({ role }) => role === "assistant").length;
      const call = (name: string, args: object) => ({
        id: `call_${done + 1}`,
        name,
        arguments: JSON.stringify(args),
      });
      const steps = [
        call("list_files", {}),
        call("write_file", { path, content: `# ${cut(ask, 40)}\n\n${ask}\n\n（下書き）\n` }),
        call("read_file", { path }),
        call("edit_file", { path, old_text: "（下書き）", new_text: "（読み直して整えました）" }),
      ];
      const step = steps[done];
      if (step) {
        yield { type: "done", text: "", usage, toolCalls: [step] };
        return;
      }
      const report = `${path} に「${cut(ask, 40)}」を書き、読み直して1か所直しました。`;
      yield { type: "delta", text: report };
      yield { type: "done", text: report, usage };
    },
  };
}
