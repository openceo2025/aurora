import type { Ports } from "@aurora/contracts";
import { z } from "zod";

const Brief = z.object({ brief: z.string() });
const Escape: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function localQuiz(fallback: Ports["text"]["house"]): Ports["text"]["house"] {
  return {
    async *stream(input, context) {
      if (!input.system?.startsWith("構想を、スマートフォンで使える日本語の診断ページ")) {
        yield* fallback.stream(input, context);
        return;
      }

      const message = input.messages.at(-1)?.content;
      const { brief } = Brief.parse(typeof message === "string" ? JSON.parse(message) : {});
      const theme = brief.trim().replace(/[&<>"']/g, (value) => Escape[value]!);
      // 実機能の配信と操作を試すためのローカル専用の定型ページ。
      const text = `<!doctype html>
<html lang="ja">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>今日の過ごし方診断</title>
<style>
body { margin: 0; background: #f4efe5; color: #273c38; font: 1rem/1.6 system-ui; }
main { max-width: 31rem; margin: auto; padding: 1.25rem; }
h1 { margin: .2rem 0 .75rem; }
details { background: white; border-radius: .6rem; padding: .65rem .85rem; margin: .6rem 0; }
summary { cursor: pointer; font-weight: 700; }
small { color: #4e605b; overflow-wrap: anywhere; }
</style></head>
<body><main>
<small>試用サンプル · 依頼「${theme || "おまかせ"}」</small>
<h1>今日の過ごし方診断</h1>
<p>空いた午後に、いま一番したいことは？</p>
<details><summary>知らない道を歩く</summary><p>小さな冒険派。最初に目が留まった景色を一枚撮ってみましょう。</p></details>
<details><summary>好きな場所でひと休み</summary><p>じっくり味わう派。最近のお気に入りを一つ、誰かに話してみましょう。</p></details>
<details><summary>誰かを誘って出かける</summary><p>つながりを楽しむ派。行き先を一つ、相手に選んでもらいましょう。</p></details>
</main></body></html>`;
      yield { type: "delta", text };
      yield { type: "done", text, usage: { costMicroUsd: 0 } };
    },
  };
}
