import { useState } from "react";
import { useNavigate } from "react-router";
import { StaffRunView, type Command } from "@aurora/contracts";
import Harbour from "./Harbour.tsx";
import { applyMove, newTown, type Town } from "./game.ts";
import type { OnlineWork } from "./server.ts";
import { workingLimit } from "./Working.tsx";

// 社員がそれぞれ同時に働く様子の試しの部屋（/lab/world?together=2。T-104）。サーバーなしで見る。
// 街の上の段に働いている社員の数が出て、押すと一覧が開く。上限の数が働いているとき、次の頼みは断られる。

const at = "2026-12-15T06:00:00.000Z";
const asks = [
  { company: "studio", id: "70ae0001-0000-4000-8000-000000000001", ask: "ねこが魚をつかまえるゲームを作って" },
  { company: "west", id: "70ae0001-0000-4000-8000-000000000002", ask: "買い物リストのアプリを作って" },
  { company: "quay", id: "70ae0001-0000-4000-8000-000000000003", ask: "明日の予定を整理して" },
  { company: "hill", id: "70ae0001-0000-4000-8000-000000000004", ask: "3分のキッチンタイマーを作って" },
];

function labTown(): Town {
  let town = newTown();
  // 空地に会社を建てるには、街に出した作品とコインが要る（InteriorLab と同じ）。
  for (let n = 1; n <= 6; n++) {
    const work = "lab-" + n;
    town = applyMove(town, { kind: "idea", id: work, company: "studio", brief: "港の小さな案内 " + n });
    town = applyMove(town, { kind: "release", id: work });
  }
  for (const [plot, name] of [
    ["west", "運河工房"],
    ["quay", "波止場舎"],
    ["hill", "丘の上制作所"],
  ] as const) {
    town = applyMove(town, { kind: "build", id: plot, name });
  }
  for (const { company, id, ask } of asks) town = applyMove(town, { kind: "idea", id, company, brief: ask });
  return town;
}

/** 質問の答えを待つ様子（サーバーなしで見せられる様子。動かして確かめる様子は、枠がページを読みに行くので使わない）。 */
const asking = {
  kind: "question" as const,
  text: "ねこは何色にしますか？",
  choices: ["白", "黒", "茶とら"],
  recommended: "茶とら",
  expiresAt: "2099-01-01T00:00:00.000Z",
  at,
};

function labRun(workId: string, companyId: string, ask: string, working: boolean, question: boolean) {
  return StaffRunView.parse({
    id: crypto.randomUUID(),
    companyId,
    workId,
    state: working ? "working" : "done",
    ask,
    reply: working ? "" : "できました。",
    steps: [],
    log: question ? [asking] : [],
    startedAt: at,
    updatedAt: at,
  });
}

function labOnline(count: number): Record<string, OnlineWork> {
  return Object.fromEntries(
    asks.map(({ company, id, ask }, n) => {
      const working = n < count;
      const question = working && n === 0;
      return [id, { working, asking: question, files: [], runs: [labRun(id, company, ask, working, question)] }];
    }),
  );
}

export function TogetherLab({ count }: { count: number }) {
  const [town, setTown] = useState(labTown);
  const [online, setOnline] = useState(() => labOnline(Math.min(count, workingLimit)));
  const [player, setPlayer] = useState("社長");
  const navigate = useNavigate();

  /** 命令を受ける（サーバーの代わり）。断るときは、サーバーと同じ一文で。 */
  async function send(command: Command) {
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (command.type !== "staff.ask") return;
    const working = Object.values(online).filter((work) => work.working);
    if (working.some((work) => work.runs.at(-1)?.companyId === command.companyId)) {
      throw new Error("社員はいま別の頼みを進めています。終わるか、止めてから頼んでください。");
    }
    if (working.length >= workingLimit) {
      throw new Error(`いまは${workingLimit}人まで同時に働けます。だれかの仕事が終わるか、止めてから頼んでください。`);
    }
    setTown((known) =>
      known.works.some(({ id }) => id === command.workId)
        ? known
        : applyMove(known, { kind: "idea", id: command.workId, company: command.companyId, brief: command.text }),
    );
    setOnline((known) => ({
      ...known,
      [command.workId]: {
        working: true,
        asking: false,
        files: [],
        runs: [
          ...(known[command.workId]?.runs ?? []),
          labRun(command.workId, command.companyId, command.text, true, false),
        ],
      },
    }));
  }

  return (
    <Harbour
      game={town}
      player={player}
      slot={1}
      online={online}
      onCommand={send}
      onTitle={() => navigate("/lab")}
      onRename={async (name) => setPlayer(name)}
      onMove={async (move) => setTown(applyMove(town, move))}
    />
  );
}
