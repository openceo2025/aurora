import type { Ports } from "@aurora/contracts";
import { z } from "zod";

const Brief = z.object({ brief: z.string() });
const Escape: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

interface Scene {
  title: string;
  intro: string;
  questions: readonly [string, string, string, string][];
  results: readonly [string, string, string][];
}

const weekend: Scene = {
  title: "午後のよりみち診断",
  intro: "予定を入れていない休日。3つの小さな選択から、きょうのあなたに似合う過ごし方を見つけよう。",
  questions: [
    [
      "駅前に着いた。最初に心が動いたのは？",
      "路地の先に見える古い看板",
      "窓辺が空いた小さな喫茶店",
      "友だちから来た「いま近くにいる」",
    ],
    [
      "自由に使える時間はあと1時間。何をする？",
      "地図を閉じて、気になる道を一つ選ぶ",
      "落ち着く席で飲み物をゆっくり選ぶ",
      "待ち合わせて、お互いの行きたい場所を聞く",
    ],
    [
      "帰り道、持ち帰りたいものは？",
      "二度と同じには撮れない景色",
      "また来たいと思った場所の名前",
      "一緒に過ごした人との小さな約束",
    ],
  ],
  results: [
    [
      "路地裏の探検家",
      "予定にないものが、あなたの休日をいきいきさせます。答えを決めてから出発するより、一歩歩いてから考えるほうが楽しめる日です。",
      "次の角だけ、いつもと反対に曲がってみる。",
    ],
    [
      "窓辺の収集家",
      "心地よい場所を一つ見つけて、しばらく味わうのが上手です。たくさん回るより、一杯の飲み物や窓の光を覚えて帰る日が似合います。",
      "気に入った場所の名前と、今日の光を一行だけメモする。",
    ],
    [
      "待ち合わせの名人",
      "予定が変わる楽しさは、人の話から生まれるタイプ。どこへ行くか以上に、誰かと選ぶ時間が休日の思い出になります。",
      "「近くで行ってみたい店ある？」と一人に聞いてみる。",
    ],
  ],
};

const creative: Scene = {
  title: "ひらめきの入口診断",
  intro: "机の上には白い紙が一枚。作品が動き出すまでの3つの場面で、あなたの始め方を見つけよう。",
  questions: [
    [
      "白い紙を前に、何から始める？",
      "気になる色や言葉を拾い集める",
      "最初の一場面をひとまず作る",
      "誰に届けたいかを思い浮かべる",
    ],
    [
      "途中で手が止まった。次に取る行動は？",
      "机を離れ、別の作品や景色を見る",
      "いちばん小さな部分だけ先に形にする",
      "身近な人に、伝わったところを聞く",
    ],
    [
      "仕上げに一つ、力を入れるなら？",
      "思いがけない組み合わせを残す",
      "冒頭と最後をきれいにつなぐ",
      "受け取る人に届く一言を選ぶ",
    ],
  ],
  results: [
    [
      "素材を拾う人",
      "関係なさそうなものの間に、面白い共通点を見つけるのが得意です。始めは散らかっていても、集めたものがあとから作品を導きます。",
      "気になるものを3つ並べ、共通する言葉を一つ探す。",
    ],
    [
      "小さく仕上げる人",
      "最初の形が見えると次の手が浮かびます。完成形まで考え込むより、一場面を試しに作ることで勢いがつきます。",
      "まず最初の一場面だけを、10分で完成させる。",
    ],
    [
      "届く言葉を選ぶ人",
      "聞く人や見る人を具体的に思い浮かべると、作品の芯がはっきりします。伝える相手が、迷ったときの手がかりになります。",
      "一人だけ顔を思い浮かべ、その人に渡す冒頭を書く。",
    ],
  ],
};

const choices = [0, 1, 2] as const;
const resultRules = choices.flatMap((first) =>
  choices.flatMap((second) =>
    choices.map((third) => {
      const result = first === third ? first : second;
      return `.quiz:has(#answer-0-${first}:checked):has(#answer-1-${second}:checked):has(#answer-2-${third}:checked) .result-${result}`;
    }),
  ),
);

export function buildLocalQuiz(brief: string) {
  const scene = /創作|読書|本|物語|漫画|マンガ|イラスト|絵|音楽|作品/.test(brief) ? creative : weekend;
  const theme = brief.trim().replace(/[&<>"']/g, (value) => Escape[value]!);
  const questions = scene.questions
    .map(
      ([question, ...answers], index) => `
<fieldset><legend><span>${index + 1} / ${scene.questions.length}</span> ${question}</legend>
${answers.map((answer, choice) => `<label><input id="answer-${index}-${choice}" type="radio" name="question-${index}"><span>${answer}</span></label>`).join("\n")}
</fieldset>`,
    )
    .join("\n");
  const results = scene.results
    .map(
      ([title, description, next], index) => `
<article class="result-card result-${index}"><h2>${title}</h2><p>${description}</p><strong>次の小さな一歩</strong><p>${next}</p></article>`,
    )
    .join("\n");
  return `<!doctype html>
<html lang="ja">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${scene.title}</title>
<style>
body { margin: 0; background: #f2efe7; color: #211e3a; font: 1rem/1.65 system-ui; }
.quiz { max-width: 39rem; margin: auto; padding: clamp(.85rem, 4vw, 2.5rem); }
header { padding: clamp(1.1rem, 5vw, 2.2rem); color: #fff7f3; border-radius: 1.25rem; background: radial-gradient(circle at 90% 15%, #a35272 0%, #493866 38%, #282647 86%); }
header p { margin-bottom: 0; }
h1 { font-size: clamp(1.45rem, 6vw, 2.3rem); margin: .3rem 0 0; line-height: 1.25; }
small { color: #ffdfaa; overflow-wrap: anywhere; display: block; }
fieldset { min-inline-size: 0; border: 0; border-radius: 1rem; background: #fffcf7; padding: .75rem 1rem 1rem; margin: 1.3rem 0; }
legend { font-weight: 700; padding: 0 .25rem; }
legend span { display: inline-block; padding: .05rem .5rem; border-radius: 99rem; color: #493866; background: #e6def1; margin-right: .25rem; }
label { display: flex; align-items: center; gap: .7rem; border: 1px solid #d6c9df; padding: .55rem .7rem; border-radius: .6rem; margin-top: .45rem; cursor: pointer; }
label:has(input:checked) { border-color: #725097; background: #eee3f4; }
input { margin: 0; flex: 0 0 auto; accent-color: #674389; }
#result { background: #2e284c; border-radius: 1rem; color: #fff7f3; padding: 1rem; }
#result h2 { margin: 0; font-size: 1.35rem; }
.result-card { display: none; }
.result-card strong { color: #ffdfaa; }
.quiz:has(#answer-0-0:checked, #answer-0-1:checked, #answer-0-2:checked):has(#answer-1-0:checked, #answer-1-1:checked, #answer-1-2:checked):has(#answer-2-0:checked, #answer-2-1:checked, #answer-2-2:checked) .unanswered { display: none; }
${resultRules.join(",\n")} { display: block; }
</style></head>
<body><main class="quiz">
<header><small>試用見本 · 依頼「${theme || "おまかせ"}」</small><h1>${scene.title}</h1><p>${scene.intro}</p></header>
${questions}
<section id="result" aria-live="polite" aria-label="診断結果"><p class="unanswered">3つとも答えると、ここに結果が出ます。</p>${results}</section>
</main></body></html>`;
}

export function localQuiz(fallback: Ports["text"]["house"]): Ports["text"]["house"] {
  return {
    async *stream(input, context) {
      if (!input.system?.startsWith("構想を、スマートフォンで使える日本語の診断ページ")) {
        yield* fallback.stream(input, context);
        return;
      }
      const message = input.messages.at(-1)?.content;
      const { brief } = Brief.parse(typeof message === "string" ? JSON.parse(message) : {});
      const text = buildLocalQuiz(brief);
      yield { type: "delta", text };
      yield { type: "done", text, usage: { costMicroUsd: 0 } };
    },
  };
}
