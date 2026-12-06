import { HarbourFormat, type Ports } from "@aurora/contracts";
import { z } from "zod";
import { harbourDraftMarker } from "./draft.ts";

const Material = z.object({ format: HarbourFormat, brief: z.string() });

const endings: Record<HarbourFormat, string> = {
  小冊子: "港の灯りが一つずつともる頃、最後の頁を閉じた。",
  謎解き: "灯台の灯は三度またたいた。数えた人だけが、扉の合言葉に気づく。",
  絵札: "札をめくるたび、波止場の色が少しずつ変わっていく。",
};

/**
 * ローカルの試用で使う、模擬の書き手。港の原稿の依頼にだけ、依頼文から決まった原稿を返す。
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
      const format = material.success ? material.data.format : "小冊子";
      const brief = (material.success ? material.data.brief : "").trim() || "港の朝";
      const theme = Array.from(brief.split("\n")[0] ?? brief)
        .slice(0, 24)
        .join("");
      const text = JSON.stringify({
        title: theme,
        body: `${brief}\n\n${endings[format]}`,
        answer: format === "謎解き" ? "三" : "",
      });
      yield { type: "done", text, usage: { costMicroUsd: 0 } };
    },
  };
}
