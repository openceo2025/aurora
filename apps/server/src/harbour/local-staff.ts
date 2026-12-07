import type { Ports } from "@aurora/contracts";
import { z } from "zod";
import { harbourConsultMarker } from "./consult-prompt.ts";

const Material = z.object({
  history: z.array(z.object({ say: z.string() })),
  say: z.string(),
  questionUsed: z.boolean(),
});

/**
 * ローカルの試用で使う、模擬の社員。相談の依頼にだけ、決まった返事を返す。外部のAIは呼ばない。
 * - 最初の発言には、質問を1つ返す。
 * - 次からは、最初の発言をもとにした企画を返す。「アプリ」と言われたら、パソコンを勧める。
 * ほかの依頼は、次の書き手にそのまま渡す。
 */
export function localHarbourStaff(next: Ports["text"]["house"]): Ports["text"]["house"] {
  return {
    async *stream(input, context) {
      const message = input.messages.at(-1)?.content;
      if (!input.system.includes(harbourConsultMarker) || typeof message !== "string") {
        yield* next.stream(input, context);
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(message);
      } catch {
        parsed = undefined;
      }
      const material = Material.safeParse(parsed);
      const say = material.success ? material.data.say.trim() : "";
      const first = (material.success ? material.data.history[0]?.say : undefined) ?? say;
      const theme =
        Array.from(first.split("\n")[0] ?? first)
          .slice(0, 20)
          .join("") || "港の朝";
      const asking = material.success && !material.data.questionUsed && material.data.history.length === 0;
      const reply = asking
        ? {
            reply: "いいですね。私はAIの社員です。誰に届ける文章にしますか？",
            question: {
              text: "誰に届ける文章にしますか？",
              options: ["自分のため", "大切な人へ"],
              recommended: "大切な人へ",
            },
            plan: null,
            suggest: null,
          }
        : {
            reply: `「${theme}」をもとに、企画にしました。よければ、この企画で作ります。`,
            question: null,
            plan: {
              title: theme,
              brief: [...new Set([first, say])].join("\n") + "\n港の言葉で、やさしく書いた短い文章。",
            },
            suggest: /アプリ/u.test(first + say) ? "computer" : null,
          };
      yield { type: "done", text: JSON.stringify(reply), usage: { costMicroUsd: 0 } };
    },
  };
}
