import { WorldView } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import type { EntryStatus } from "../entry/api.ts";
import type { IslandFile } from "./files.ts";
import type { Town } from "./game.ts";
import {
  commandFor,
  commandForChange,
  harbourFromView,
  importFrom,
  portraitCommands,
  prologueFile,
  routeFor,
  type HarbourRoute,
} from "./server.ts";

const at = "2026-12-09T03:00:00.000Z";
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const work = (n: number) => uuid("3b3b3b3b", n);
const run = (n: number) => uuid("5a5a5a5a", n);
const studio = {
  id: "studio",
  name: "汐風制作室",
  agent: "澪",
  face: "mio",
  tone: "穏やか",
  preference: "短く書く。",
} as const;
const record = {
  player: "汐見",
  phase: "harbour",
  welcome: false,
  source: "new",
  companies: [
    { ...studio, greeting: "おかえりなさい。", portrait: 2 },
    { id: "west", name: "運河西の工房", agent: "航", face: "ritsu", tone: "気さく", preference: "" },
  ],
  furniture: ["telescope"],
  released: 1,
  updatedAt: at,
};
const file = (n: number, path: string) => ({ workId: work(n), path, version: 1, chars: 10, updatedAt: at });
const staffRun = (n: number, workNo: number, state: string, ask: string, reply = "") => ({
  id: run(n),
  companyId: workNo === 2 ? "west" : "studio",
  workId: work(workNo),
  state,
  ask,
  reply,
  steps: [],
  startedAt: at,
  updatedAt: at,
});

function viewOf(harbourRecord: unknown, coins = 340) {
  return WorldView.parse({
    v: 1,
    profile: { userId: uuid("11111111", 1), displayName: "", accepted: true, monthlySpendCapYen: 0 },
    wallet: { milliEnergy: 0, coins, planId: "free", talksLeftToday: 0, voicedLinesLeftToday: 0 },
    homes: [],
    lastSeq: 0,
    serverTime: at,
    harbour: { works: [], consults: [], record: harbourRecord },
    // 写しは新しい順。0 は端末から取り込んだ作品（頼みがない）。
    staff: {
      works: [
        { id: work(2), companyId: "west", title: "運河の地図", files: [], createdAt: at, updatedAt: at },
        {
          id: work(1),
          companyId: "studio",
          title: "朝市の案内",
          files: [file(1, "朝市の案内.md")],
          releasedAt: at,
          createdAt: at,
          updatedAt: at,
        },
        {
          id: work(0),
          companyId: "studio",
          title: "灯台の手紙",
          files: [file(0, "本文.md")],
          createdAt: at,
          updatedAt: at,
        },
      ],
      runs: [
        staffRun(3, 2, "working", "運河の地図を作って"),
        staffRun(2, 1, "done", "見出しを足して", "朝市の案内.md に見出しを足しました。"),
        staffRun(1, 1, "done", "朝市の案内を作って", "朝市の案内.md を書きました。"),
      ],
    },
  });
}

/** 端末の港の記録（会社2つ、作品2つ、望遠鏡。残高 70）。 */
const town: Town = {
  version: 2,
  companies: [
    { ...studio, greeting: "おかえりなさい。", portrait: "data:image/webp;base64,UklGRg==" },
    { id: "west", name: "運河西の工房", agent: "航", face: "ritsu", tone: "気さく", preference: "" },
  ],
  works: [
    {
      id: "device-1",
      company: "studio",
      brief: "灯台の手紙",
      title: "灯台の手紙",
      body: "嵐の夜、灯台守は古い手紙を開いた。",
      kind: "text",
      released: true,
      notes: "取材：灯台は明治の建築。",
      versions: Array.from({ length: 25 }, (_, index) => ({ title: `版${index + 1}`, body: `本文${index + 1}` })),
    },
    {
      id: "device-2",
      company: "west",
      brief: "運河の地図",
      title: "運河の地図",
      body: "運河の朝。",
      kind: "text",
      released: false,
      notes: "",
      versions: [],
    },
  ],
  ledger: [
    { id: "welcome", label: "開業支度金", amount: 100 },
    { id: "release-device-1", label: "お祝い", amount: 120 },
    { id: "build-west", label: "設立", amount: -120 },
    { id: "telescope", label: "望遠鏡", amount: -30 },
  ],
  archive: false,
  telescope: true,
  welcome: false,
};
const harbourFile: IslandFile = { phase: "harbour", token: "t1", savedAt: at, player: "汐見", town };

describe("港の経路（T-098）", () => {
  const routes: [EntryStatus | undefined, HarbourRoute][] = [
    [undefined, "device"],
    [{ step: "login", available: false }, "device"],
    [{ step: "login", available: true }, "account"],
    [{ step: "invite" }, "account"],
    [{ step: "consent", version: "draft-1", countries: ["米国"] }, "account"],
    [{ step: "ready" }, "view"],
  ];
  it.each(routes)("%j なら %s", (entry, route) => {
    expect(routeFor(entry)).toBe(route);
  });
});

describe("写しから港の画面の形を作る（T-098）", () => {
  it("会社・作品・コイン・家具を、端末の港と同じ形にする", () => {
    const harbour = harbourFromView(viewOf(record));
    expect(harbour?.town).toEqual({
      version: 2,
      companies: [
        { ...studio, greeting: "おかえりなさい。", portrait: "/api/harbour/portraits/studio?v=2" },
        { id: "west", name: "運河西の工房", agent: "航", face: "ritsu", tone: "気さく", preference: "" },
      ],
      // 港の画面は古い順。本文は社員の報告。作業中は作業中と出す。報告のない作品は、ファイルを開く画面がまだないことを出す（T-101）。
      works: [
        {
          id: work(0),
          company: "studio",
          brief: "灯台の手紙",
          title: "灯台の手紙",
          body: "ファイルを開く画面は、準備しています。",
          kind: "text",
          released: false,
          notes: "",
          versions: [],
        },
        {
          id: work(1),
          company: "studio",
          brief: "朝市の案内を作って",
          title: "朝市の案内",
          body: "朝市の案内.md に見出しを足しました。",
          kind: "text",
          released: true,
          notes: "",
          versions: [],
        },
        {
          id: work(2),
          company: "west",
          brief: "運河の地図を作って",
          title: "運河の地図",
          body: "航が作業しています。",
          kind: "text",
          released: false,
          notes: "",
          versions: [],
        },
      ],
      ledger: [{ id: "wallet", label: "いまの残高", amount: 340 }],
      archive: false,
      telescope: true,
      welcome: false,
    });
    expect(harbour?.works).toEqual({
      [work(0)]: { working: false, asking: false, reported: false, files: ["本文.md"], runs: [] },
      [work(1)]: {
        working: false,
        asking: false,
        reported: true,
        files: ["朝市の案内.md"],
        // 話す画面のやりとりは、古い頼みから（T-099）。
        runs: [expect.objectContaining({ id: run(1) }), expect.objectContaining({ id: run(2) })],
      },
      [work(2)]: {
        working: true,
        asking: false,
        reported: false,
        files: [],
        runs: [expect.objectContaining({ id: run(3), log: [] })],
      },
    });
  });

  it("会社を開く前は、港の画面を作らず、序章の形にする", () => {
    const founding = { ...record, phase: "founding", partner: "kai", companies: [], furniture: [], released: 0 };
    expect(harbourFromView(viewOf(founding))).toBeUndefined();
    expect(harbourFromView(viewOf(null))).toBeUndefined();
    const chosen = viewOf(founding).harbour?.record;
    expect(chosen && prologueFile(chosen)).toMatchObject({ phase: "founding", partner: "kai", player: "汐見" });
    const arrival = viewOf({ ...founding, phase: "arrival", partner: undefined }).harbour?.record;
    expect(arrival && prologueFile(arrival)).toMatchObject({ phase: "arrival", player: "汐見", savedAt: at });
    const partners = viewOf({ ...founding, phase: "partners", partner: undefined }).harbour?.record;
    expect(partners && prologueFile(partners)).toMatchObject({ phase: "partners" });
  });
});

describe("港の操作を命令にする（T-098）", () => {
  const harbour = harbourFromView(viewOf(record));
  const current = harbour?.town ?? town;

  it("作りたいものは社員への頼み（staff.ask）、街に出すは staff.release になる", () => {
    expect(
      commandFor({ kind: "idea", id: work(5), company: "studio", brief: " 朝市の案内を作って " }, current, () =>
        run(5),
      ),
    ).toEqual({ type: "staff.ask", runId: run(5), workId: work(5), companyId: "studio", text: "朝市の案内を作って" });
    expect(commandFor({ kind: "release", id: work(1) }, current)).toEqual({ type: "staff.release", workId: work(1) });
    expect(commandFor({ kind: "build", id: "quay", name: "波止場の店" }, current)).toEqual({
      type: "harbour.build",
      plot: "quay",
      name: "波止場の店",
    });
    expect(commandFor({ kind: "tool", id: "archive" }, current)).toEqual({ type: "harbour.place", item: "archive" });
    expect(commandFor({ kind: "greeted" }, current)).toEqual({ type: "harbour.greeted" });
    // 頼みの番号は UUID（サーバーの作品の番号と同じ形）。
    const ask = commandFor({ kind: "idea", id: work(6), company: "west", brief: "地図" }, current);
    expect(ask).toMatchObject({ type: "staff.ask", runId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4/) });
  });

  it("社員の設定は、立ち絵を選び直したときだけ送る（新しい絵、外す）", () => {
    const custom = {
      kind: "custom",
      id: "studio",
      agent: "澪さん",
      face: "mio",
      tone: "端的",
      preference: " 結論から。 ",
      greeting: "",
    } as const;
    const base = {
      type: "harbour.customize",
      companyId: "studio",
      agent: "澪さん",
      face: "mio",
      tone: "端的",
      preference: "結論から。",
    };
    expect(commandFor({ ...custom, portrait: "/api/harbour/portraits/studio?v=2" }, current)).toEqual(base);
    expect(commandFor({ ...custom, portrait: "data:image/webp;base64,AAAA" }, current)).toEqual({
      ...base,
      portrait: "data:image/webp;base64,AAAA",
    });
    expect(commandFor({ ...custom, portrait: undefined, greeting: "どうぞ。" }, current)).toEqual({
      ...base,
      greeting: "どうぞ。",
      portrait: null,
    });
    // 立ち絵のない会社で外しても、送らない。
    expect(commandFor({ ...custom, id: "west", portrait: undefined }, current)).toEqual({ ...base, companyId: "west" });
  });

  it("手で直すことと資料は、サーバーの港ではまだ使えない", () => {
    expect(() => commandFor({ kind: "edit", id: work(1), title: "題", body: "本文" }, current)).toThrow(
      "この港では、作品を手で直す画面はまだ使えません。",
    );
    expect(() => commandFor({ kind: "note", id: work(1), text: "メモ" }, current)).toThrow();
  });

  it("序章の操作は航海記録の命令になり、名前は端末の記録と同じ決まりで確かめる", () => {
    expect(commandForChange({ type: "start", player: " 汐見 " })).toEqual({ type: "harbour.begin", player: "汐見" });
    expect(commandForChange({ type: "listen" })).toEqual({ type: "harbour.listen" });
    expect(commandForChange({ type: "choose", partner: "nagi" })).toEqual({ type: "harbour.choose", partner: "nagi" });
    expect(commandForChange({ type: "reconsider" })).toEqual({ type: "harbour.reconsider" });
    expect(commandForChange({ type: "found", name: "汐風制作室" })).toEqual({
      type: "harbour.found",
      name: "汐風制作室",
    });
    expect(commandForChange({ type: "rename", player: "汐見 遥" })).toEqual({
      type: "harbour.rename",
      player: "汐見 遥",
    });
    expect(() => commandForChange({ type: "start", player: "  " })).toThrow("名前を入力してください。");
    expect(() => commandForChange({ type: "found", name: "" })).toThrow("会社の名前を入力してください。");
    expect(() => commandForChange({ type: "erase" })).toThrow("アカウントの航海記録では使えません");
  });
});

describe("端末の記録を取り込む形にする（T-098）", () => {
  it("会社（立ち絵を除く）・家具・残高・作品と前の版を持ち込み、立ち絵は会社ごとの命令にする", () => {
    expect(importFrom(harbourFile)).toEqual({
      player: "汐見",
      phase: "harbour",
      welcome: false,
      companies: [
        { ...studio, greeting: "おかえりなさい。" },
        { id: "west", name: "運河西の工房", agent: "航", face: "ritsu", tone: "気さく", preference: "" },
      ],
      furniture: ["telescope"],
      coins: 70,
      works: [
        {
          companyId: "studio",
          title: "灯台の手紙",
          body: "嵐の夜、灯台守は古い手紙を開いた。",
          notes: "取材：灯台は明治の建築。",
          released: true,
          // 前の版は新しい20まで。
          versions: town.works[0]!.versions.slice(-20),
        },
        { companyId: "west", title: "運河の地図", body: "運河の朝。", notes: "", released: false, versions: [] },
      ],
    });
    expect(portraitCommands(harbourFile)).toEqual([
      {
        type: "harbour.customize",
        companyId: "studio",
        agent: "澪",
        face: "mio",
        tone: "穏やか",
        preference: "短く書く。",
        greeting: "おかえりなさい。",
        portrait: "data:image/webp;base64,UklGRg==",
      },
    ]);
  });

  it("作品は新しい100まで。以前の記録は聞いた名前で、会社を開く前の記録はその段のまま", () => {
    const many = {
      ...town,
      works: Array.from({ length: 105 }, (_, index) => ({ ...town.works[1]!, id: `w${index}`, title: `作品${index}` })),
    };
    const imported = importFrom({ ...harbourFile, town: many });
    expect(imported.works).toHaveLength(100);
    expect(imported.works[0]?.title).toBe("作品5");

    const legacy: IslandFile = { phase: "legacy", token: "t2", savedAt: at, town };
    expect(importFrom(legacy, "旅人")).toMatchObject({ player: "旅人", phase: "harbour", coins: 70 });
    expect(() => importFrom(legacy)).toThrow();

    expect(importFrom({ phase: "founding", token: "t3", savedAt: at, player: "旅人", partner: "ren" })).toEqual({
      player: "旅人",
      phase: "founding",
      partner: "ren",
      welcome: false,
      companies: [],
      furniture: [],
      coins: 0,
      works: [],
    });
    expect(portraitCommands({ phase: "arrival", token: "t4", savedAt: at, player: "旅人" })).toEqual([]);
  });
});
