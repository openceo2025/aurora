import type { Ports } from "@aurora/contracts";
import { z } from "zod";
import { harbourDraftMarker } from "./draft.ts";

const Material = z.object({ brief: z.string() });

/**
 * ローカルの試用で使う、模擬の書き手。港の文章の依頼にだけ、依頼文から決まった文章を返す。
 * 外部のAIは呼ばない。ほかの依頼は、次の書き手にそのまま渡す。
 */
export function localHarbourWriter(next: Ports["text"]["house"]): Ports["text"]["house"] {
  return {
    async *stream(input, context) {
      const message = input.messages.at(-1)?.content;
      if (!input.system.includes(harbourDraftMarker) || typeof message !== "string") {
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
      const brief = (material.success ? material.data.brief : "").trim() || "港の朝";
      const theme = Array.from(brief.split("\n")[0] ?? brief)
        .slice(0, 24)
        .join("");
      const text = JSON.stringify({
        title: theme,
        body: `${brief}\n\n港の灯りが一つずつともる頃、この文章は仕上がった。`,
      });
      yield { type: "done", text, usage: { costMicroUsd: 0 } };
    },
  };
}
