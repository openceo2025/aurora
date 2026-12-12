import { useState } from "react";
import { Link } from "react-router";
import { StaffFileView, StaffRunView } from "@aurora/contracts";
import { Open, type FileSource, type OpenedWork } from "./Open.tsx";
import { createKeeper, type Keeper } from "./kept.ts";
import { Glyph } from "./Glyph.tsx";
import "./world.css";
import "./talk.css";

// できたものを開く画面の試しの部屋（/lab/open。T-101）。サーバーなしで、様子ごとに見る。
// ページは手元の中身を枠（srcdoc）に入れる。配る側の隔離（応答の決まり）は、ここでは通らない。

const workId = "3b3b3b3b-0000-4000-8000-000000000001";
const at = "2026-12-12T03:00:00.000Z";

const game = `<!doctype html><html lang="ja"><meta charset="utf-8"><title>ぽんぽん</title>
<style>html,body{margin:0;height:100%;overflow:hidden;background:#173a3a;color:#fff;font-family:sans-serif}
#dot{position:absolute;width:74px;height:74px;border:0;border-radius:50%;background:#ffd25e}
p{margin:14px;font-size:18px}</style>
<p id="count">まるを押してください</p><button id="dot" aria-label="まる"></button>
<script>
const dot=document.getElementById("dot"),count=document.getElementById("count");let score=0;
function move(){dot.style.left=Math.random()*(innerWidth-74)+"px";dot.style.top=50+Math.random()*(innerHeight-130)+"px"}
dot.addEventListener("click",()=>{score++;count.textContent=score+"回";move()});addEventListener("resize",move);move();
</script></html>`;
const trip = `# 一泊二日の持ち物

**前の日の夜**に、ここまで入れておきます。

- [x] 着替え 1組
- [ ] 充電器
- [ ] 歯ブラシ

## 当日の朝

1. 財布とスマホ
2. 切符

| もの | 数 |
|---|---|
| 靴下 | 2 |
| タオル | 1 |
`;
const texts: Record<string, string> = {
  "ゲーム.html": game,
  // 配る側の補いの代わりに、自分でエラーを伝える。
  "止まるゲーム.html": game.replace(
    "</script>",
    'parent.postMessage({kind:"error",error:{message:"ReferenceError: star is not defined",line:12}},"*");</script>',
  ),
  "持ち物.md": trip,
  "メモ.txt": "色は黄色。\nもう少し速くしてもよい。",
};

const file = (path: string, version = 1) =>
  StaffFileView.parse({ workId, path, version, chars: Array.from(texts[path] ?? "").length, updatedAt: at });
const run = (ask: string, state: "done" | "working") =>
  StaffRunView.parse({
    id: "5a5a5a5a-0000-4000-8000-000000000001",
    companyId: "studio",
    workId,
    state,
    ask,
    reply: "",
    steps: [],
    startedAt: at,
    updatedAt: at,
  });

const base = { id: workId, released: false, asking: false, working: false };
const scenes: Record<string, OpenedWork> = {
  ゲーム: { ...base, title: "まるを押すゲーム", files: [file("ゲーム.html")], runs: [run("まるを押すゲーム", "done")] },
  文書: { ...base, title: "旅の持ち物", files: [file("持ち物.md")], runs: [run("旅の持ち物", "done")] },
  ファイルが複数: {
    ...base,
    title: "まるを押すゲーム",
    files: [file("メモ.txt"), file("持ち物.md"), file("ゲーム.html", 3)],
    runs: [run("まるを押すゲーム", "done")],
  },
  エラーが出た: { ...base, title: "まるを押すゲーム", files: [file("止まるゲーム.html")], runs: [] },
  保存を待っている: { ...base, title: "まるを押すゲーム", files: [file("ゲーム.html")], runs: [] },
  作業中: {
    ...base,
    title: "まるを押すゲーム",
    working: true,
    files: [file("ゲーム.html")],
    runs: [run("もっと速くして", "working")],
  },
  まだファイルがない: {
    ...base,
    title: "まるを押すゲーム",
    working: true,
    files: [],
    runs: [run("ゲーム", "working")],
  },
};

const source: FileSource = {
  page: ({ path }) => ({ srcDoc: texts[path] ?? "" }),
  text: async ({ path }) => texts[path] ?? "",
  save: ({ path }) => "data:application/octet-stream;charset=utf-8," + encodeURIComponent(texts[path] ?? ""),
};

// ここでは何も残さない。「保存を待っている」は、開いたあとで、つながらなくなった様子。
const keeper = createKeeper({ save: async () => "done", erase: async () => undefined });
let down = false;
const offline: Keeper = {
  ...keeper,
  state: () => (down ? "waiting" : "saved"),
  subscribe(listener) {
    const timer = setTimeout(() => {
      down = true;
      listener();
    }, 500);
    return () => {
      clearTimeout(timer);
      down = false;
    };
  },
};

export default function OpenLab() {
  const [scene, setScene] = useState("ゲーム"),
    [notice, setNotice] = useState("");
  const work = scenes[scene]!;
  return (
    <main className="wm-game wt-lab">
      <div className="wt-lab-bar">
        <label>
          様子
          <select
            value={scene}
            onChange={(e) => {
              setScene(e.target.value);
              setNotice("");
            }}
          >
            {Object.keys(scenes).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <Link to="/lab">試しの部屋へ</Link>
      </div>
      {notice && (
        <p className="wt-lab-notice" role="status">
          {notice}
        </p>
      )}
      <div className="wm-sheet wm-fill">
        <section className="wm-paper">
          <header>
            <h2>{work.title}</h2>
            <button className="wm-iconbutton" aria-label="閉じる" onClick={() => setNotice("閉じます。")}>
              <Glyph name="close" />
            </button>
          </header>
          <Open
            key={scene}
            work={work}
            agent="澪"
            source={source}
            keeper={scene === "保存を待っている" ? offline : keeper}
            onTalk={(words) => setNotice(words ?? "社員と話す画面を開きます。")}
            onRelease={() => setNotice("街に出します。")}
          />
        </section>
      </div>
    </main>
  );
}
