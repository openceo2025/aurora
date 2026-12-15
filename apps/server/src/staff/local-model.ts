import { staffFileKind, type TextMessage, type TextPort, type TextRequest } from "@aurora/contracts";
import { z } from "zod";
import { questionTool, staffMarker, trialTool } from "./persona.ts";
import { askHeading, checkHeading, cut } from "./request.ts";

/** 発言の文（文の部品のときは空）。 */
const textOf = (message: TextMessage | undefined) => (typeof message?.content === "string" ? message.content : "");

/** 今回の頼み（最初の発言の、見出しより後ろ）。 */
function askOf(input: TextRequest) {
  const text = textOf(input.messages.find(({ role }) => role === "user"));
  return text.slice(text.lastIndexOf(askHeading) + askHeading.length).trim() || "頼み";
}

/** 報告の前の確かめ（T-122）の発言か。 */
const isCheck = (message: TextMessage | undefined) =>
  message?.role === "user" && textOf(message).startsWith(checkHeading);

/** 作業中に届いたひとこと（最初の発言より後ろの、利用者の発言の本文。報告の前の確かめは除く。T-099）。 */
function saidOf(input: TextRequest) {
  return input.messages
    .filter((message, index) => message.role === "user" && index > 0 && !isCheck(message))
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

/** 頼みの1行目から、文書の名前を作る（パスに使えない字は ・ にする）。 */
function documentName(ask: string) {
  const base = cut(ask.split("\n")[0] ?? ask, 20)
    .replace(unusable, "・")
    .trim();
  return `${base === "" || base === "." || base === ".." ? "文書" : base}.md`;
}

/** 動かして使うものの頼みなら、そのものの名前。文書の頼みなら undefined。 */
const playable = (ask: string) =>
  /ゲーム|アプリ|ページ|サイト/u.exec(ask)?.[0] ?? (listed.test(ask) ? "アプリ" : undefined);
/** 書いて残すものの頼み（T-119）。ゲームの頼みでなければ、小さなリストのアプリを作る。 */
const listed = /リスト|ToDo|家計簿/iu;
const isList = (ask: string) => !/ゲーム/u.test(ask) && (listed.test(ask) || /アプリ/u.test(ask));

/** 道具の返事のうち、name の道具の最後のもの。 */
function resultOf(input: TextRequest, name: string) {
  const call = input.messages
    .flatMap((message) => (message.role === "assistant" ? (message.toolCalls ?? []) : []))
    .findLast((made) => made.name === name);
  const reply = input.messages.find((message) => message.role === "tool" && message.toolCallId === call?.id);
  return reply && textOf(reply);
}

/**
 * わざと入れる間違い（T-103）。ない働きを呼ぶ1行で、動かすとそこで止まる。頼みに「まちがえて」があれば、
 * 動かして確かめるとすぐ見つかる所（start）に、「見落として」があれば、数秒見ただけでは出ない所（later）に入れる。
 */
const slipLine = "  prepareStars(); // ここが間違い";
type Slip = "start" | "later" | undefined;
const slipOf = (ask: string): Slip =>
  /まちがえて|間違えて/u.test(ask) ? "start" : /見落として/u.test(ask) ? "later" : undefined;
const slipAt = (slip: Slip, place: Slip) => (slip === place ? `\n${slipLine}` : "");
/** 間違いの1行を消す。 */
const fixSlip = (path: string) => call("edit_file", { path, old_text: `${slipLine}\n`, new_text: "" });

/** 続きの頼みで直すファイル。一覧の返事から選ぶ（動くもの、なければ最後の文書）。新しく作るときは undefined。 */
function existingPath(input: TextRequest, ask: string) {
  const listed = resultOf(input, "list_files") ?? "";
  const paths = [...listed.matchAll(/^(.+)（版\d+、\d+字）$/gmu)].flatMap(([, path]) => (path ? [path] : []));
  const page = paths.find((path) => staffFileKind(path) === "page");
  return page ?? (playable(ask) ? undefined : paths.findLast((path) => staffFileKind(path) === "document"));
}

/** 模擬の社員が作るゲームの決まり。ファイルの中の1行（const settings = …;）に入れ、続きの頼みではこの行を直す。 */
const GameSettings = z.object({ title: z.string(), speed: z.number(), color: z.string(), note: z.string() });
type GameSettings = z.infer<typeof GameSettings>;

/** 模擬の社員が作るリストのアプリの決まり（T-119）。size は文字の大きさ（px）。 */
const ListSettings = z.object({ title: z.string(), size: z.number(), color: z.string(), note: z.string() });
type ListSettings = z.infer<typeof ListSettings>;

const settingsLine = (settings: GameSettings | ListSettings) =>
  `const settings = ${JSON.stringify(settings).replaceAll("<", "\\u003c")};`;

const colors: [RegExp, string][] = [
  [/赤/u, "#ff6b5e"],
  [/青/u, "#6fb7ff"],
  [/緑/u, "#7fdc8f"],
  [/桃|ピンク/u, "#ff9ccf"],
  [/白/u, "#ffffff"],
];

/** 頼みの言葉で、ゲームの決まりを変える。速さと色のほかは、頼みを画面に書くだけ。 */
function adjusted(settings: GameSettings, words: string): GameSettings {
  const faster = /速|早|はや/u.test(words);
  const slower = /遅|ゆっくり/u.test(words);
  return {
    ...settings,
    speed: Math.round(settings.speed * (faster ? 1.6 : slower ? 0.6 : 1) * 100) / 100,
    color: colors.find(([word]) => word.test(words))?.[1] ?? settings.color,
    note: cut(words.replaceAll("\n", " "), 40),
  };
}

/** 頼みの言葉で、リストの決まりを変える。大きさと色のほかは、頼みを画面に書くだけ。 */
function adjustedList(settings: ListSettings, words: string): ListSettings {
  const larger = /見やす|大き/u.test(words);
  const smaller = /小さ/u.test(words);
  return {
    ...settings,
    size: Math.min(34, Math.max(14, settings.size + (larger ? 5 : smaller ? -3 : 0))),
    color: colors.find(([word]) => word.test(words))?.[1] ?? settings.color,
    note: cut(words.replaceAll("\n", " "), 40),
  };
}

/** リストの題。頼みの中の「買い物リスト」などの言葉。 */
const listTitle = (ask: string) => cut(/[^、。\s]*?(?:リスト|ToDo|家計簿)/iu.exec(ask)?.[0] ?? "わたしのリスト", 20);

/** 書いて残せる小さなリストのアプリ（T-119）。書いたことは localStorage に入れる。 */
function listPage(settings: ListSettings, slip?: Slip) {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>リスト</title>
<style>
html, body { margin: 0; height: 100%; background: #fbf8ef; color: #26352f; font-family: sans-serif; }
body { display: flex; flex-direction: column; box-sizing: border-box; padding: 14px; }
h1 { margin: 0 0 4px; padding-left: 10px; border-left: 8px solid; font-size: 24px; }
p { margin: 0 0 10px; font-size: 14px; color: #5d6b63; }
form { display: flex; gap: 8px; }
input[type=text] { flex: 1; min-width: 0; padding: 12px; border: 1px solid #9aa79f; border-radius: 10px; font-size: 18px; }
button { min-width: 44px; min-height: 44px; border: 0; border-radius: 10px; background: #2f6b52; color: #fff; font-size: 16px; font-weight: 700; }
ul { flex: 1; overflow-y: auto; margin: 12px 0 0; padding: 0; list-style: none; }
li { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid #ddd8c6; }
label { flex: 1; display: flex; align-items: center; gap: 12px; min-height: 44px; overflow-wrap: anywhere; }
label input { width: 24px; height: 24px; }
.done { text-decoration: line-through; opacity: 0.55; }
li button { background: #e9e3d0; color: #6b3b2a; }
</style>
</head>
<body>
<h1 id="title"></h1>
<p id="note"></p>
<form id="form"><input id="text" type="text" aria-label="書くこと" placeholder="書いて足す" autocomplete="off"><button>足す</button></form>
<ul id="list"></ul>
<script>
${settingsLine(settings)}
const pick = (id) => document.getElementById(id);
let items = [];
try { items = JSON.parse(localStorage.getItem("items") || "[]"); } catch { items = []; }
function keep() {${slipAt(slip, "later")}
  try { localStorage.setItem("items", JSON.stringify(items)); } catch { pick("note").textContent = "これ以上は書けません。"; }
}
function draw() {${slipAt(slip, "start")}
  pick("list").replaceChildren(...items.map((item, index) => {
    const row = document.createElement("li"), label = document.createElement("label");
    const check = document.createElement("input"), text = document.createElement("span"), drop = document.createElement("button");
    check.type = "checkbox"; check.checked = item.done;
    check.addEventListener("change", () => { item.done = check.checked; keep(); draw(); });
    text.textContent = item.text; text.className = item.done ? "done" : "";
    drop.type = "button"; drop.textContent = "消す";
    drop.addEventListener("click", () => { items.splice(index, 1); keep(); draw(); });
    label.append(check, text); row.append(label, drop);
    return row;
  }));
}
pick("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = pick("text").value.trim();
  if (!text) return;
  items.push({ text, done: false });
  pick("text").value = "";
  keep(); draw();
});
pick("title").textContent = settings.title;
pick("title").style.borderColor = settings.color;
pick("note").textContent = settings.note ? "ひとこと：" + settings.note : "";
pick("list").style.fontSize = settings.size + "px";
draw();
</script>
</body>
</html>
`;
}

/** 指で遊べる小さなゲーム（落ちてくる星を、かごで受け止める）。1つの HTML で、外の部品は使わない。 */
function gamePage(settings: GameSettings, slip?: Slip) {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>星ひろい</title>
<style>
html, body { margin: 0; height: 100%; overflow: hidden; background: #14284a; color: #fff; font-family: sans-serif; }
canvas { display: block; width: 100%; height: 100%; touch-action: none; }
#score { position: fixed; top: 10px; left: 14px; font-size: 18px; }
#panel { position: fixed; inset: 0; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 20px; text-align: center; background: #14284acc; }
#panel[hidden] { display: none; }
h1 { margin: 0; font-size: 30px; }
p { margin: 0; font-size: 16px; }
button { min-width: 180px; padding: 14px 20px; border: 0; border-radius: 12px; background: #ffd25e; color: #14284a; font-size: 19px; font-weight: 700; }
</style>
</head>
<body>
<canvas id="sea"></canvas>
<div id="score"></div>
<div id="panel"><h1 id="title"></h1><p id="message"></p><p id="note"></p><button id="start">はじめる</button></div>
<script>
${settingsLine(settings)}
const pick = (id) => document.getElementById(id);
const canvas = pick("sea"), pen = canvas.getContext("2d");
let width = 0, height = 0, basket = 0, stars = [], score = 0, misses = 0, playing = false, last = 0, next = 0;
let best = Number(localStorage.getItem("best") || 0);
function fit() {
  const scale = window.devicePixelRatio || 1;
  width = innerWidth; height = innerHeight;
  canvas.width = width * scale; canvas.height = height * scale;
  pen.setTransform(scale, 0, 0, scale, 0, 0);
  basket = basket || width / 2;
}
function show(message, label) {
  pick("title").textContent = settings.title;
  pick("message").textContent = message;
  pick("note").textContent = settings.note ? "ひとこと：" + settings.note : "";
  pick("start").textContent = label;
  pick("panel").hidden = false;
}
function count() { pick("score").textContent = playing ? "星 " + score + " / のこり " + (3 - misses) : ""; }
function start() {${slipAt(slip, "start")}
  stars = []; score = 0; misses = 0; next = 0; playing = true; last = performance.now();
  pick("panel").hidden = true;
  count();
  requestAnimationFrame(tick);
}
function finish() {${slipAt(slip, "later")}
  playing = false;
  best = Math.max(best, score);
  localStorage.setItem("best", String(best));
  count();
  show(score + "こ ひろいました（いちばん多いとき " + best + "こ）", "もう一度");
}
function star(x, y, r) {
  pen.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, size = i % 2 ? r * 0.45 : r;
    pen.lineTo(x + Math.cos(a) * size, y + Math.sin(a) * size);
  }
  pen.closePath();
  pen.fill();
}
function tick(now) {
  if (!playing) return;
  const step = Math.min((now - last) / 1000, 0.05);
  last = now;
  next -= step;
  if (next <= 0) {
    stars.push({ x: 24 + Math.random() * (width - 48), y: -20 });
    next = 0.9 / settings.speed;
  }
  const floor = height - 70;
  for (const one of stars) {
    one.y += (150 + score * 4) * settings.speed * step;
    if (one.y > floor && one.y < floor + 30 && Math.abs(one.x - basket) < 52) { one.gone = true; score++; count(); }
    else if (one.y > height + 20) { one.gone = true; misses++; count(); }
  }
  stars = stars.filter((one) => !one.gone);
  pen.clearRect(0, 0, width, height);
  pen.fillStyle = settings.color;
  for (const one of stars) star(one.x, one.y, 17);
  pen.fillStyle = "#c98a4b";
  pen.beginPath();
  pen.roundRect(basket - 46, floor, 92, 34, [6, 6, 18, 18]);
  pen.fill();
  if (misses >= 3) finish(); else requestAnimationFrame(tick);
}
canvas.addEventListener("pointermove", (event) => { basket = event.clientX; });
canvas.addEventListener("pointerdown", (event) => { basket = event.clientX; });
addEventListener("resize", fit);
pick("start").addEventListener("click", start);
fit();
show("指でかごを動かして、星を受け止めます。3つ落としたら、おしまい。", "はじめる");
</script>
</body>
</html>
`;
}

/** 決まりの1行を読み、言葉のとおりに変える。模擬の社員が書いた形でなければ undefined。 */
function adjustLine(text: string, words: string) {
  try {
    const value: unknown = JSON.parse(text);
    const game = GameSettings.safeParse(value).data;
    if (game) return settingsLine(adjusted(game, words));
    const list = ListSettings.safeParse(value).data;
    return list && settingsLine(adjustedList(list, words));
  } catch {
    return undefined;
  }
}

/** 続きの頼みでの直し方。ゲームとリストは決まりの1行、文書は終わりに足す。 */
function revision(path: string, words: string, current: string) {
  if (/エラー/u.test(words) && current.includes(slipLine)) return fixSlip(path);
  const line = /^const settings = (\{.*\});$/mu.exec(current);
  const adjustedLine = line?.[1] ? adjustLine(line[1], words) : undefined;
  if (line && adjustedLine) return call("edit_file", { path, old_text: line[0], new_text: adjustedLine });
  // 模擬の社員が作っていないページは、直し方を知らないので、1行足すだけにする。
  const added = staffFileKind(path) === "page" ? `<p>${words.replaceAll("<", "&lt;")}</p>` : `追記：${words}`;
  return call("write_file", { path, content: `${current.trimEnd()}\n\n${added}\n` });
}

const call = (name: string, args: object) => ({ name, arguments: JSON.stringify(args) });

/** 1手。添える一言と、呼ぶ道具。 */
type Step = [thought: string, make: () => ReturnType<typeof call>];

/** 動かして確かめた結果（道具の返事から読む。T-103）。動かしていなければ undefined。 */
function trialOf(input: TextRequest) {
  const text = resultOf(input, trialTool);
  if (text === undefined) return undefined;
  const errors = Number(/^エラーが(\d+)つ出ました。$/mu.exec(text)?.[1] ?? 0);
  return {
    errors,
    unseen: !/スマホの大きさで動かしました/u.test(text),
    stuck: text.includes("画面の様子が返ってきませんでした"),
    slipped: text.includes("prepareStars"),
  };
}

/** 待つ。止められていれば待たない。 */
function wait(ms: number, signal?: { aborted: boolean }) {
  return ms > 0 && !signal?.aborted ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

/** 社員の仕事の依頼か（指示に staffMarker があり、道具を渡された依頼）。 */
export const isStaffRequest = (input: { system: string; tools?: readonly unknown[] }) =>
  input.system.includes(staffMarker) && Boolean(input.tools?.length);

/**
 * 外部のAIを呼ばない、模擬の社員。社員の仕事（指示に staffMarker があり、道具を渡された依頼）にだけ、
 * 決まった順で答える：（頼みに「？」があれば、1回だけ聞く →）一覧を見る → 書く → 読み直す → 1か所直す → 報告する。
 * 頼みに「ゲーム」「ページ」などがあれば指で遊べる小さなゲームを、「リスト」「ToDo」「家計簿」「アプリ」があれば
 * 書いて残せる小さなリストのアプリを（T-119）、1つの HTML で作る。
 * 続きの頼みでは、前に作った同じファイルを直す（一覧を見る → 読む → 直す → 報告する。T-101）。
 * 動くものは、報告の前に動かして確かめ、自分の入れた間違いでエラーが出たら、直してもう一度動かす（T-103）。
 * 報告の前の確かめ（T-122）が届いたら、まだ動かしていないページがあれば動かし、なければ同じ報告を返す。
 * どの道具にも、いま何をするかの一言を添える。答えと、作業中に届いたひとことは、ファイルと報告に入れる（T-099）。
 * 何手目かは、依頼の中の社員の返事の数で決める。ほかの依頼は、次の部品にそのまま渡す。
 * delayMs は1回の呼び出しで待つ時間（ローカルの試用で、途中を見て、口を挟み、止められるように）。試験では待たない。
 */
export function localStaffModel(next?: TextPort, costMicroUsd = 0, delayMs = 0): TextPort {
  return {
    async *stream(input, context) {
      if (!isStaffRequest(input)) {
        if (!next) throw new Error("社員の仕事だけを受け持つ、模擬の社員です。");
        yield* next.stream(input, context);
        return;
      }
      await wait(delayMs, context.signal);
      const ask = askOf(input);
      const said = saidOf(input);
      const answer = answerOf(input);
      const thing = playable(ask);
      const existing = existingPath(input, ask);
      const path = existing ?? (thing ? `${thing}.html` : documentName(ask));
      const usage = { costMicroUsd };
      const done = input.messages.filter(({ role }) => role === "assistant").length;
      const words = [ask, ...said].join("／");
      const first: Step[] = [["まず、作業場のファイルを見ます。", () => call("list_files", {})]];
      if (/[？?]/u.test(ask)) {
        first.unshift(["雰囲気を決める前に、1つだけ聞きます。", () => call(questionTool, mockQuestion)]);
      }
      const list = isList(ask);
      const game: GameSettings = { title: "星ひろい", speed: 1, color: "#ffd25e", note: "" };
      const paper: ListSettings = { title: listTitle(ask), size: 18, color: "#7fdc8f", note: "" };
      const note = cut([answer, ...said].filter(Boolean).join("／"), 40);
      const heard = said.join("／");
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
      const rest: Step[] = existing
        ? [
            [`「${path}」を読みます。`, () => call("read_file", { path })],
            [
              "頼まれたところを直します。",
              () => {
                // 道具の返事の1行目は見出し（パスと版）。
                const current = resultOf(input, "read_file") ?? "";
                return revision(path, words, current.slice(current.indexOf("\n") + 1));
              },
            ],
          ]
        : thing
          ? [
              [
                `「${path}」を作ります。`,
                () =>
                  call("write_file", {
                    path,
                    content: list ? listPage(paper, slipOf(ask)) : gamePage(game, slipOf(ask)),
                  }),
              ],
              ["書いたものを読み直します。", () => call("read_file", { path })],
              [
                "最初の画面を1か所直します。",
                () =>
                  call("edit_file", {
                    path,
                    old_text: settingsLine(list ? paper : game),
                    new_text: settingsLine({ ...(list ? adjustedList(paper, heard) : adjusted(game, heard)), note }),
                  }),
              ],
            ]
          : [
              [`「${path}」を書きます。`, () => call("write_file", { path, content: draft })],
              ["書いたものを読み直します。", () => call("read_file", { path })],
              [
                "言い回しを1か所直します。",
                () => call("edit_file", { path, old_text: "（下書き）", new_text: "（読み直して整えました）" }),
              ],
            ];
      const steps = [...first, ...rest];
      const trial = trialOf(input);
      if (staffFileKind(path) === "page") {
        const lastCall = input.messages.findLast((message) => message.role === "assistant")?.toolCalls?.at(-1)?.name;
        const checked = lastCall === trialTool;
        if (done >= steps.length && !checked) {
          steps[done] = ["動かして確かめます。", () => call(trialTool, { path })];
        } else if (checked && trial?.slipped) {
          steps[done] = ["エラーが出たので、原因の1行を直します。", () => fixSlip(path)];
        }
      }
      // 報告の前の確かめ（T-122）には、まだ動かしていないページがあれば動かし、なければ同じ報告を返す。
      const check = input.messages.at(-1);
      const step: Step | undefined = isCheck(check)
        ? textOf(check).includes("まだ動かしていないページ")
          ? ["確かめの前に、もう一度動かします。", () => call(trialTool, { path })]
          : undefined
        : steps[done];
      if (step) {
        const [text, make] = step;
        yield { type: "done", text, usage, toolCalls: [{ id: `call_${done + 1}`, ...make() }] };
        return;
      }
      const latest = said.at(-1);
      const report = [
        existing
          ? `${path} を「${cut(ask, 40)}」のとおりに直しました。`
          : thing
            ? list
              ? `${path} に、書いて残せる「${paper.title}」を作り、読み直して1か所直しました。書いたことは、次に開いても残ります。`
              : `${path} に、指で遊べる小さなゲーム「${game.title}」を作り、読み直して1か所直しました。`
            : `${path} に「${cut(ask, 40)}」を書き、読み直して1か所直しました。`,
        ...(trial
          ? [
              trial.unseen
                ? "画面が開いていなかったので、動かして確かめてはいません。"
                : trial.errors > 0
                  ? `動かすと、エラーが${trial.errors}つ残っています。`
                  : trial.stuck
                    ? "動かすと、途中で止まってしまい、確かめられませんでした。"
                    : "動かして、エラーが出ないことを確かめました。",
            ]
          : []),
        ...(answer ? [`雰囲気は「${answer}」にしました。`] : []),
        ...(latest ? [`途中でいただいた「${cut(latest, 40)}」も受け取りました。`] : []),
      ].join("");
      yield { type: "delta", text: report };
      yield { type: "done", text: report, usage };
    },
  };
}
