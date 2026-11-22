import type { Ports } from "@aurora/contracts";
import { z } from "zod";

interface Puzzle {
  title: string;
  place: string;
  lead: string;
  clues: readonly string[];
  rounds: readonly { prompt: string; choices: readonly string[]; correct: number }[];
  miss: string;
  success: string;
}

const lighthouse: Puzzle = {
  title: "霧の灯台",
  place: "北の岬 · 01",
  lead: "霧の向こうに船が一隻。灯台守の手帳を頼りに、安全な水路を知らせよう。",
  clues: ["濃い霧では、白い光は波にまぎれて見えない。", "船が港へ入るときは、長い光を二度。"],
  rounds: [
    { prompt: "レンズはどれ？", choices: ["白", "琥珀", "消灯"], correct: 1 },
    { prompt: "どんな合図を送る？", choices: ["長い光を二度", "短い光を三度", "つけたまま"], correct: 0 },
  ],
  miss: "まだ船は霧の向こう。手帳を読み直して、色か合図を変えてみよう。",
  success: "船が水路を見つけた。港から短く汽笛が返ってきた。",
};

const greenhouse: Puzzle = {
  title: "真夜中の温室",
  place: "旧市街 · 02",
  lead: "夜だけ咲く花が、もうすぐ開く。手入れ帳の記録から、花に合う準備を選ぼう。",
  clues: ["月を好む花には、暖房を使わない。冷たい風を少しだけ。", "根は乾いたままでいい。夜の霧が葉をぬらす。"],
  rounds: [
    { prompt: "温室をどうする？", choices: ["暖房を点ける", "窓を閉め切る", "窓を少し開ける"], correct: 2 },
    { prompt: "水はどうする？", choices: ["根元にかける", "水はやらない", "鉢を水に浸す"], correct: 1 },
  ],
  miss: "まだつぼみは固い。手入れ帳の二つの記録を照らし合わせよう。",
  success: "涼しい風のなかで、銀色の花がひらいた。夜明けまでは、もう少し。",
};

export function buildLocalMinigame(brief: string) {
  const puzzle = /花|植物|温室|庭/.test(brief) ? greenhouse : lighthouse;
  const rounds = puzzle.rounds
    .map(
      ({ prompt, choices }, round) =>
        `<fieldset><legend>${prompt}</legend>${choices
          .map(
            (label, index) =>
              `<label><input id="choice-${round}-${index}" type="radio" name="round-${round}"><span>${label}</span></label>`,
          )
          .join("")}</fieldset>`,
    )
    .join("");
  const played = puzzle.rounds.map((_, round) => `:has(input[name="round-${round}"]:checked)`).join("");
  const solved = puzzle.rounds.map(({ correct }, round) => `:has(#choice-${round}-${correct}:checked)`).join("");
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${puzzle.title}</title><style>
body { margin: 0; background: #0f222a; color: #e7f1ef; font: 1rem/1.6 system-ui; }
main { max-width: 39rem; margin: auto; padding: clamp(.85rem, 4vw, 2rem); }
header { padding: clamp(1rem, 5vw, 2rem); background: linear-gradient(125deg, #1a3947, #28515b); border-radius: 1.15rem; }
header p { margin-bottom: 0; }
small { color: #f9d1a3; }
h1 { margin: .2rem 0; font-size: clamp(1.6rem, 7vw, 2.5rem); }
details, fieldset, section { margin: 1rem 0; border: 1px solid #49656d; border-radius: .8rem; padding: .7rem .85rem; }
summary, label { cursor: pointer; }
details ul { padding-inline-start: 1.2rem; margin-top: .4rem; }
fieldset { min-inline-size: 0; }
legend { font-weight: 700; color: #f9d1a3; }
label { display: flex; align-items: center; gap: .65rem; min-height: 44px; padding: .1rem .55rem; border-radius: .45rem; }
label:has(input:checked) { background: #36616c; }
input { accent-color: #e6b889; }
section { background: #1a3947; }
section p { margin: 0; }
.miss, .success, main${played} .waiting { display: none; }
main${played} .miss, main${solved} .success { display: block; }
main${solved} .miss { display: none; }
</style></head><body><main>
<header><small>試用見本 · ${puzzle.place}</small><h1>${puzzle.title}</h1><p>${puzzle.lead}</p></header>
<details open><summary>手がかり</summary><ul>${puzzle.clues.map((clue) => "<li>" + clue + "</li>").join("")}</ul></details>
${rounds}
<section aria-live="polite" aria-label="結果"><p class="waiting">二つ決めると、結果が出ます。</p><p class="miss">${puzzle.miss}</p><p class="success">${puzzle.success}</p></section>
</main></body></html>`;
}

const Input = z.object({ brief: z.string() });
export function localMinigame(fallback: Ports["text"]["house"]): Ports["text"]["house"] {
  return {
    async *stream(input, context) {
      if (!input.system?.startsWith("構想を、スマートフォンで遊べる日本語のミニゲーム")) {
        yield* fallback.stream(input, context);
        return;
      }
      const message = input.messages.at(-1)?.content;
      const { brief } = Input.parse(typeof message === "string" ? JSON.parse(message) : {});
      const text = buildLocalMinigame(brief);
      yield { type: "delta", text };
      yield { type: "done", text, usage: { costMicroUsd: 0 } };
    },
  };
}
