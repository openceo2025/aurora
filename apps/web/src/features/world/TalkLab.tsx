import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { StaffRunView, type Command, type StaffLogEntry } from "@aurora/contracts";
import { newId } from "../../net/id.ts";
import { type Company } from "./game.ts";
import { Talk, type TalkWork } from "./Talk.tsx";
import { runningTrial, waitingQuestion } from "./talk.ts";
import "./world.css";
import "./talk.css";

// 社員と話す画面の試しの部屋（/lab/talk。T-099）。サーバーなしで、偽の出来事を流して様子ごとに見る。
// 「社員を動かす」がオンなら、模擬の社員（apps/server の localStaffModel）と同じ順で、1.2秒ごとに1手進める。

const company: Company = { id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" };
const base = Date.parse("2026-12-10T01:00:00.000Z");
const at = (seconds: number) => new Date(base + seconds * 1000).toISOString();
const later = (iso: string, seconds: number) => new Date(Date.parse(iso) + seconds * 1000).toISOString();
const id = (n: number) => `1ab0${String(n).padStart(4, "0")}-0000-4000-8000-000000000000`;

type LabWork = TalkWork & { id: string };
type Works = Record<string, LabWork>;
type Scene = "new" | "working" | "trial" | "question" | "done" | "stopped" | "failed" | "busy";
const scenes: Record<Scene, string> = {
  new: "新しい作品",
  working: "進めている途中",
  trial: "動かして確かめる",
  question: "質問",
  done: "報告",
  stopped: "止めた",
  failed: "失敗",
  busy: "ほかの作品を進めている",
};

function run(n: number, workId: string, ask: string, state: string, log: StaffLogEntry[], more: object = {}) {
  return StaffRunView.parse({
    id: id(100 + n),
    companyId: "studio",
    workId,
    state,
    ask,
    reply: "",
    steps: [],
    log,
    startedAt: at(n * 60),
    updatedAt: at(n * 60 + 30),
    ...more,
  });
}
const thought = (text: string, time: string): StaffLogEntry => ({ kind: "thought", text, at: time });
const tool = (name: "list_files" | "read_file" | "write_file" | "edit_file", time: string, path?: string) =>
  ({ kind: "tool", tool: name, ok: true, at: time, ...(path ? { path } : {}) }) satisfies StaffLogEntry;
const question = (time: string): StaffLogEntry => ({
  kind: "question",
  text: "雰囲気はどれにしますか？",
  choices: ["明るく", "落ち着いて", "にぎやかに"],
  recommended: "明るく",
  expiresAt: later(time, 120),
  at: time,
});
/** 動かして確かめるもの。配る側の補いの代わりに、自分で様子を伝える。 */
const trialPage = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#14284a;color:#fff;font:30px sans-serif}
div{position:absolute;left:150px;font-size:70px;animation:a 1.4s linear infinite}@keyframes a{from{top:-80px}to{top:680px}}</style>
<p>星ひろい</p><div>★</div><script>
const post=(data)=>parent.postMessage(data,"*"),look={text:"星ひろい",buttons:["はじめる"]};
post({kind:"running"});setTimeout(()=>post({kind:"tried",opened:look,pressed:"はじめる",after:look}),4500);</script>`;
/** 頼みの1行目から作るファイルの名前（模擬の社員と同じ形）。 */
const fileOf = (ask: string) => (ask.split("\n")[0] ?? ask).slice(0, 20).replace(/[\\/]/g, "・") + ".md";

/** 様子ごとの、作品と開いている作品。 */
function sceneOf(scene: Scene): { works: Works; open: string | null } {
  const work = id(1),
    other = id(2);
  const ask = "朝市の案内を作って";
  const path = fileOf(ask);
  const early: StaffLogEntry[] = [
    thought("まず、作業場のファイルを見ます。", at(62)),
    tool("list_files", at(63)),
    { kind: "said", text: "見出しは短めにしてね", heard: true, at: at(64) },
    thought(`「${path}」を書きます。見出しは短めにします。`, at(66)),
    tool("write_file", at(67), path),
  ];
  const title = { title: "朝市の案内を作って" };
  const one = (runs: StaffRunView[]): Works => ({ [work]: { id: work, ...title, runs } });
  switch (scene) {
    case "new":
      return { works: { [other]: { id: other, title: "灯台の手紙", runs: [] } }, open: null };
    case "working":
      return { works: one([run(1, work, ask, "working", early)]), open: work };
    case "trial":
      return {
        works: one([
          run(1, work, "星をひろうゲームを作って", "working", [
            thought("「ゲーム.html」を作ります。", at(62)),
            tool("write_file", at(63), "ゲーム.html"),
            thought("動かして確かめます。", at(64)),
            { kind: "trial", trial: 1, path: "ゲーム.html", version: 1, state: "tried", errors: 1, at: at(64) },
            thought("エラーが出たので、原因の1行を直します。", at(70)),
            tool("edit_file", at(71), "ゲーム.html"),
            { kind: "trial", trial: 2, path: "ゲーム.html", version: 2, state: "running", errors: 0, at: at(72) },
          ]),
        ]),
        open: work,
      };
    case "question":
      return {
        works: one([
          run(1, work, "朝市の案内を作って。雰囲気は？", "working", [
            thought("雰囲気を決める前に、1つだけ聞きます。", at(62)),
            question(new Date(Date.now()).toISOString()),
          ]),
        ]),
        open: work,
      };
    case "done":
      return {
        works: one([
          run(
            1,
            work,
            ask,
            "done",
            [...early, thought("書いたものを読み直します。", at(70)), tool("read_file", at(71), path)],
            {
              reply: "## 朝市の案内\n**見出し**を短くして、書きました。\n- 開く時間を足した\n- 地図の場所を書いた",
            },
          ),
          run(
            2,
            work,
            "写真の場所も入れて",
            "done",
            [
              thought("「写真の場所」を足します。", at(122)),
              tool("edit_file", at(123), path),
              { kind: "tool", tool: "edit_file", path: "写真.md", ok: false, at: at(124) },
            ],
            { reply: `${path} に写真の場所を足しました。` },
          ),
        ]),
        open: work,
      };
    case "stopped":
      return {
        works: one([
          run(
            1,
            work,
            ask,
            "stopped",
            [...early, { kind: "said", text: "やっぱり英語でも", heard: false, at: at(68) }],
            {
              stopReason: "user",
            },
          ),
        ]),
        open: work,
      };
    case "failed":
      return {
        works: one([run(1, work, ask, "failed", early.slice(0, 2), { failure: "provider_failed" })]),
        open: work,
      };
    case "busy":
      return {
        works: {
          ...one([run(1, work, ask, "done", early, { reply: `${path} に書きました。` })]),
          [other]: { id: other, title: "運河の地図", runs: [run(2, other, "運河の地図を作って", "working", [])] },
        },
        open: work,
      };
  }
}

/** 模擬の社員の手順。何手目かは、考えていることの数で決める。 */
function plan(ask: string) {
  const path = fileOf(ask);
  const steps: ((time: string) => StaffLogEntry[])[] = [
    (time) => [thought("まず、作業場のファイルを見ます。", time), tool("list_files", time)],
    (time) => [thought(`「${path}」を書きます。`, time), tool("write_file", time, path)],
    (time) => [thought("書いたものを読み直します。", time), tool("read_file", time, path)],
    (time) => [thought("言い回しを1か所直します。", time), tool("edit_file", time, path)],
  ];
  return /[？?]/.test(ask)
    ? [(time: string) => [thought("雰囲気を決める前に、1つだけ聞きます。", time), question(time)], ...steps]
    : steps;
}

/** 進めている頼みを1手進める。答えを待っている間は、期限が来るまで進めない。 */
function advance(current: StaffRunView, time: string): StaffRunView {
  if (current.state !== "working") return current;
  const waiting = waitingQuestion(current);
  if (waiting) {
    if (Date.parse(waiting.expiresAt) > Date.parse(time)) return current;
    return answered(current, waiting.recommended, "timeout", time);
  }
  if (runningTrial(current)) return current;
  // 口を挟んだ言葉は、次の手で届く。
  const log = current.log.map((entry) => (entry.kind === "said" && !entry.heard ? { ...entry, heard: true } : entry));
  const step = plan(current.ask)[log.filter(({ kind }) => kind === "thought").length];
  if (step) return { ...current, log: [...log, ...step(time)], updatedAt: time };
  const choice = log.find((entry) => entry.kind === "question")?.answer?.text;
  const said = log.filter((entry) => entry.kind === "said").at(-1);
  const reply =
    `${fileOf(current.ask)} に「${current.ask.slice(0, 40)}」を書き、読み直して1か所直しました。` +
    (choice ? `雰囲気は「${choice}」にしました。` : "") +
    (said?.kind === "said" ? `途中でいただいた「${said.text.slice(0, 40)}」も受け取りました。` : "");
  return { ...current, log, state: "done", reply, updatedAt: time };
}

function answered(current: StaffRunView, text: string, by: "owner" | "omakase" | "timeout", time: string) {
  return {
    ...current,
    log: current.log.map((entry) =>
      entry.kind === "question" && !entry.answer ? { ...entry, answer: { text, by, at: time } } : entry,
    ),
    updatedAt: time,
  };
}

export default function TalkLab() {
  const [scene, setScene] = useState<Scene>("working"),
    [live, setLive] = useState(true),
    [notice, setNotice] = useState("");
  const [state, setState] = useState(() => sceneOf("working"));
  // 命令を受けるときに、いまの作品を読む（描くときには読まない）。
  const current = useRef(state);
  useEffect(() => {
    current.current = state;
  }, [state]);
  const { works, open } = state;
  const update = (change: (works: Works) => Works) =>
    setState((previous) => ({ ...previous, works: change(previous.works) }));
  const latestOf = (runId: string) =>
    Object.values(current.current.works)
      .flatMap(({ runs }) => runs)
      .find(({ id: known }) => known === runId);
  const replaceRun = (next: StaffRunView) =>
    update((all) => {
      const work = all[next.workId];
      return work ? { ...all, [work.id]: { ...work, runs: work.runs.map((r) => (r.id === next.id ? next : r)) } } : all;
    });

  // 1.2秒ごとに、進めている頼みを1手進める。
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => {
      const time = new Date().toISOString();
      update((all) =>
        Object.fromEntries(
          Object.entries(all).map(([key, work]) => [key, { ...work, runs: work.runs.map((r) => advance(r, time)) }]),
        ),
      );
    }, 1200);
    return () => clearInterval(timer);
  }, [live]);

  /** 命令を受ける（サーバーの代わり）。断るときは、サーバーと同じ一文で。 */
  async function send(command: Command) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const time = new Date().toISOString();
    switch (command.type) {
      case "staff.ask": {
        const all = current.current.works;
        if (Object.values(all).some(({ runs }) => runs.at(-1)?.state === "working")) {
          throw new Error("社員はいま別の頼みを進めています。終わるか、止めてから頼んでください。");
        }
        const next = StaffRunView.parse({
          id: command.runId,
          companyId: "studio",
          workId: command.workId,
          state: "working",
          ask: command.text,
          reply: "",
          steps: [],
          log: [],
          startedAt: time,
          updatedAt: time,
        });
        update((known) => {
          const work = known[command.workId];
          return {
            ...known,
            [command.workId]: work
              ? { ...work, runs: [...work.runs, next] }
              : { id: command.workId, title: command.text.split("\n")[0]?.slice(0, 40) ?? "", runs: [next] },
          };
        });
        return;
      }
      case "staff.say": {
        const target = latestOf(command.runId);
        if (target?.state !== "working") throw new Error("社員はもう作業を終えています。続きを頼めます。");
        replaceRun({ ...target, log: [...target.log, { kind: "said", text: command.text, heard: false, at: time }] });
        return;
      }
      case "staff.answer": {
        const target = latestOf(command.runId);
        const waiting = waitingQuestion(target);
        if (!target || !waiting) throw new Error("答えを待っている質問はありません。");
        replaceRun(answered(target, command.text ?? waiting.recommended, command.text ? "owner" : "omakase", time));
        return;
      }
      case "staff.tried": {
        const target = latestOf(command.runId);
        if (!target) return;
        const errors = command.report.errors.length;
        replaceRun({
          ...target,
          log: target.log.map((entry) =>
            entry.kind === "trial" && entry.trial === command.trial ? { ...entry, state: "tried", errors } : entry,
          ),
        });
        return;
      }
      case "staff.stop": {
        const target = latestOf(command.runId);
        if (target?.state === "working")
          replaceRun({ ...target, state: "stopped", stopReason: "user", updatedAt: time });
        return;
      }
      default:
        throw new Error("この試しの部屋では使えない命令です。");
    }
  }

  const work = open ? works[open] : undefined;
  const busy = Object.values(works).find(({ id: known, runs }) => known !== open && runs.at(-1)?.state === "working");
  const previous = open === null ? Object.values(works).at(-1) : undefined;
  return (
    <main className="wm-game wt-lab">
      <div className="wt-lab-bar">
        <label>
          様子
          <select
            value={scene}
            onChange={(e) => {
              const next = Object.keys(scenes).find((key): key is Scene => key === e.target.value);
              if (!next) return;
              setScene(next);
              setNotice("");
              setState(sceneOf(next));
            }}
          >
            {Object.entries(scenes).map(([key, label]) => (
              <option value={key} key={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
          社員を動かす
        </label>
        <Link to="/lab">試しの部屋へ</Link>
      </div>
      {notice && (
        <p className="wt-lab-notice" role="status">
          {notice}
        </p>
      )}
      <div className="wm-sheet wm-fill">
        <section className="wm-paper" aria-label={company.agent + "と話す"}>
          <header>
            <h2>{company.agent}と話す</h2>
          </header>
          <Talk
            key={scene}
            company={company}
            player="汐見"
            workId={open}
            work={work}
            busy={busy && { id: busy.id, title: busy.title }}
            previous={previous && { id: previous.id, title: previous.title }}
            send={send}
            onOpen={(next) => setState((known) => ({ ...known, open: next }))}
            onRead={() => setNotice("できたものを開く画面は、/lab/open で見られます。")}
            newId={newId}
            trialSource={() => ({ srcDoc: trialPage })}
          />
        </section>
      </div>
    </main>
  );
}
