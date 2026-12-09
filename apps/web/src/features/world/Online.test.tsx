import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { WorldView, type CommandEnvelope } from "@aurora/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createFakeStream } from "../../net/index.ts";
import type { EntryApi, EntryStatus } from "../entry/api.ts";
import type { IslandFile } from "./files.ts";
import type { Town } from "./game.ts";
import { Gate } from "./Island.tsx";

const at = "2026-12-09T03:00:00.000Z";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeAll(() => {
  // jsdom にない、ダイアログの表示と、動きの設定と、描く時機を補う。
  if (typeof HTMLDialogElement.prototype.showModal !== "function") {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
  }
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: true,
    media,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  }));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
    setTimeout(() => callback(performance.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
});
afterAll(() => {
  vi.unstubAllGlobals();
});

const entryOf = (status: EntryStatus | Error): EntryApi => ({
  async read() {
    if (status instanceof Error) throw status;
    return status;
  },
  async start() {},
  async invite() {
    return undefined;
  },
  async accept() {
    return true;
  },
  async logout() {},
});

function viewOf(record: unknown) {
  return WorldView.parse({
    v: 1,
    profile: { userId: "11111111-0000-4000-8000-000000000001", displayName: "", accepted: true, monthlySpendCapYen: 0 },
    wallet: { milliEnergy: 0, coins: 100, planId: "free", talksLeftToday: 0, voicedLinesLeftToday: 0 },
    homes: [],
    lastSeq: 0,
    serverTime: at,
    harbour: { works: [], consults: [], record },
    staff: { works: [], runs: [] },
  });
}

const town: Town = {
  version: 2,
  companies: [
    {
      id: "studio",
      name: "汐風制作室",
      agent: "澪",
      face: "mio",
      tone: "穏やか",
      preference: "",
      portrait: "data:image/webp;base64,UklGRg==",
    },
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
      notes: "",
      versions: [],
    },
  ],
  ledger: [
    { id: "welcome", label: "開業支度金", amount: 100 },
    { id: "release-device-1", label: "お祝い", amount: 120 },
  ],
  archive: false,
  telescope: false,
  welcome: false,
};

/** 港の入口を、ログインの状態・写し・この端末の記録を決めて描く。送った命令を返す。 */
function show(status: EntryStatus | Error, view = viewOf(null), device: (IslandFile | null)[] = []) {
  const sent: CommandEnvelope[] = [];
  const transport = createFakeStream(view, [], async (request) => {
    sent.push(request);
    return { ok: true };
  });
  render(
    <MemoryRouter initialEntries={["/home"]}>
      <Routes>
        <Route
          path="/home"
          element={<Gate start="town" entry={entryOf(status)} transport={transport} readDevice={async () => device} />}
        />
        <Route path="/account" element={<p>ログインの入口</p>} />
      </Routes>
    </MemoryRouter>,
  );
  return { commands: () => sent.map(({ command }) => command) };
}

describe("港の入口（T-098）", () => {
  const toDevice: [string, EntryStatus | Error][] = [
    ["状態を読めない", new Error("offline")],
    ["ログインが用意されていない", { step: "login", available: false }],
  ];
  it.each(toDevice)("%sなら、端末の港を開く", async (_label, status) => {
    show(status);
    // 決まるまでも、タイトルの文字は出ている。
    expect(screen.getByRole("heading", { name: "Aurora" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "ファイル1 空き" })).toBeTruthy();
    expect(screen.queryByText("アカウントの航海記録は、まだありません。")).toBeNull();
  });

  const toAccount: [string, EntryStatus][] = [
    ["ログインが要る", { step: "login", available: true }],
    ["招待コードが要る", { step: "invite" }],
    ["同意が要る", { step: "consent", version: "draft-1", countries: ["米国"] }],
  ];
  it.each(toAccount)("%sなら、ログインの入口へ", async (_label, status) => {
    show(status);
    expect(await screen.findByText("ログインの入口")).toBeTruthy();
  });

  it("写しに港がなければ（港をつないでいないサーバー）、端末の港を開く", async () => {
    const view = WorldView.parse({ ...viewOf(null), harbour: undefined });
    show({ step: "ready" }, view);
    expect(await screen.findByRole("button", { name: "ファイル1 空き" })).toBeTruthy();
  });

  it("記録がなければ「はじめから」と取り込みを出し、はじめからで名前を送る", async () => {
    const harbourFile: IslandFile = { phase: "harbour", token: "t1", savedAt: at, player: "汐見", town };
    const { commands } = show({ step: "ready" }, viewOf(null), [harbourFile, null, null]);
    expect(await screen.findByText("アカウントの航海記録は、まだありません。")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "この端末の記録を取り込む" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "続きから" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "はじめから" }));
    fireEvent.change(screen.getByRole("textbox", { name: "あなたの名前" }), { target: { value: "汐見" } });
    fireEvent.click(screen.getByRole("button", { name: /この名前で始める/ }));
    await waitFor(() => expect(commands()).toEqual([{ type: "harbour.begin", player: "汐見" }]));
    // 記録は出来事で届く。届くまで待つ。
    expect(await screen.findByText("航海記録を開いています")).toBeTruthy();
  });

  it("端末の記録を選び、確かめてから取り込み、立ち絵は会社ごとに送る", async () => {
    const harbourFile: IslandFile = { phase: "harbour", token: "t1", savedAt: at, player: "汐見", town };
    const { commands } = show({ step: "ready" }, viewOf(null), [null, harbourFile, null]);
    fireEvent.click(await screen.findByRole("button", { name: "この端末の記録を取り込む" }));
    fireEvent.click(await screen.findByRole("button", { name: "ファイル2 汐見" }));
    expect(screen.getByText(/「汐見」の航海記録を、アカウントに取り込みますか？/)).toBeTruthy();
    expect(commands()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "取り込む" }));
    await waitFor(() => expect(commands()).toHaveLength(2));
    expect(commands()).toEqual([
      {
        type: "harbour.import",
        record: {
          player: "汐見",
          phase: "harbour",
          welcome: false,
          companies: [{ id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" }],
          furniture: [],
          coins: 220,
          works: [
            {
              companyId: "studio",
              title: "灯台の手紙",
              body: "嵐の夜、灯台守は古い手紙を開いた。",
              notes: "",
              released: true,
              versions: [],
            },
          ],
        },
      },
      {
        type: "harbour.customize",
        companyId: "studio",
        agent: "澪",
        face: "mio",
        tone: "穏やか",
        preference: "",
        portrait: "data:image/webp;base64,UklGRg==",
      },
    ]);
  });

  it("以前の記録は、名前を聞いてから取り込む", async () => {
    const legacy: IslandFile = { phase: "legacy", token: "t2", savedAt: at, town };
    const { commands } = show({ step: "ready" }, viewOf(null), [legacy, null, null]);
    fireEvent.click(await screen.findByRole("button", { name: "この端末の記録を取り込む" }));
    fireEvent.click(await screen.findByRole("button", { name: "ファイル1 以前の記録" }));
    fireEvent.change(screen.getByRole("textbox", { name: "あなたの名前" }), { target: { value: "旅人" } });
    fireEvent.click(screen.getByRole("button", { name: "取り込む" }));
    await waitFor(() => expect(commands()[0]).toMatchObject({ type: "harbour.import", record: { player: "旅人" } }));
  });

  const record = {
    player: "汐見",
    phase: "harbour",
    welcome: false,
    source: "new",
    companies: [{ id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" }],
    furniture: [],
    released: 0,
    updatedAt: at,
  };

  it("記録があれば「続きから」で港に入り、開業の日のあいさつから社員と話す画面を開いて頼む（staff.ask。T-099）", async () => {
    const { commands } = show({ step: "ready" }, viewOf({ ...record, welcome: true }));
    expect(screen.queryByRole("button", { name: "はじめから" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "続きから" }));
    fireEvent.click(await screen.findByRole("button", { name: "企画を相談する" }));
    await waitFor(() => expect(commands()).toEqual([{ type: "harbour.greeted" }]));
    const talk = await screen.findByRole("dialog", { name: "澪と話す" });
    expect(within(talk).getByText(/汐見、/)).toBeTruthy();
    fireEvent.change(within(talk).getByRole("textbox", { name: "頼みごと" }), {
      target: { value: "朝市の案内を作って" },
    });
    fireEvent.click(within(talk).getByRole("button", { name: "澪に頼む" }));
    await waitFor(() => expect(commands()).toHaveLength(2));
    expect(commands()[1]).toEqual({
      type: "staff.ask",
      runId: expect.stringMatching(uuid),
      workId: expect.stringMatching(uuid),
      companyId: "studio",
      text: "朝市の案内を作って",
    });
    // 作品は出来事で届く。それまでは、送った頼みを出す。
    expect(await within(talk).findByText("届きました")).toBeTruthy();
    expect(within(talk).getByText("朝市の案内を作って")).toBeTruthy();
  });

  it("質問している作品は作品帳に出し、作品から社員と話す画面を開いて答える（staff.answer。T-099）", async () => {
    const workId = "3b3b3b3b-0000-4000-8000-000000000001";
    const runId = "5a5a5a5a-0000-4000-8000-000000000001";
    const view = WorldView.parse({
      ...viewOf(record),
      staff: {
        works: [{ id: workId, companyId: "studio", title: "朝市の案内", files: [], createdAt: at, updatedAt: at }],
        runs: [
          {
            id: runId,
            companyId: "studio",
            workId,
            state: "working",
            ask: "朝市の案内を作って。雰囲気は？",
            reply: "",
            steps: [],
            log: [
              { kind: "thought", text: "雰囲気を決める前に、1つだけ聞きます。", at },
              {
                kind: "question",
                text: "雰囲気はどれにしますか？",
                choices: ["明るく", "落ち着いて", "にぎやかに"],
                recommended: "明るく",
                expiresAt: "2026-12-09T03:02:00.000Z",
                at,
              },
            ],
            startedAt: at,
            updatedAt: at,
          },
        ],
      },
    });
    const { commands } = show({ step: "ready" }, view);
    fireEvent.click(await screen.findByRole("button", { name: "続きから" }));
    fireEvent.click(await screen.findByRole("button", { name: "作品帳" }));
    fireEvent.click(await screen.findByRole("button", { name: /朝市の案内.*質問しています/ }));
    fireEvent.click(await screen.findByRole("button", { name: "澪と話す" }));
    const talk = await screen.findByRole("dialog", { name: "澪と話す" });
    expect(within(talk).getByText("雰囲気はどれにしますか？")).toBeTruthy();
    fireEvent.click(within(talk).getByRole("button", { name: "おまかせ" }));
    await waitFor(() => expect(commands()).toEqual([{ type: "staff.answer", runId }]));
    expect(within(talk).getByText("おまかせで答えています")).toBeTruthy();
  });
});
