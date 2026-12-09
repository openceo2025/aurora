import { AgentId, EventEnvelope, LineId, WorldView, type CommandEnvelope } from "@aurora/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareCommand } from "./commands.ts";
import { createFakeStream } from "./fake.ts";
import { applyEvent, needsSnapshot } from "./reduce.ts";
import { createWorldStore } from "./store.ts";
import type { GameTransport, StreamCallbacks } from "./transport.ts";

const at = "2026-11-18T04:00:00.000Z";
const id = (digit: number) => `11111111-0000-4000-8000-00000000000${digit}`;
const snapshot = WorldView.parse({
  v: 1,
  profile: { userId: id(1), displayName: "", accepted: true, monthlySpendCapYen: 0 },
  wallet: { milliEnergy: 50, coins: 0, planId: "free", talksLeftToday: 0, voicedLinesLeftToday: 0 },
  homes: [],
  lastSeq: 0,
  serverTime: at,
});
const event = (seq: number, identifier = seq) =>
  EventEnvelope.parse({
    id: id(identifier),
    seq,
    at,
    v: 1,
    event: { type: "wallet.changed", milliEnergy: 50, coins: seq, reason: "加算" },
  });

function driver() {
  const close = vi.fn();
  let callbacks: StreamCallbacks | undefined;
  const view = vi.fn<GameTransport["view"]>().mockResolvedValue(snapshot);
  const connect = vi.fn<GameTransport["connect"]>((_after, handlers) => {
    callbacks = handlers;
    return close;
  });
  const store = createWorldStore({
    view,
    connect,
    async command() {
      return { ok: true };
    },
  });
  return { store, view, connect, close, callbacks: () => callbacks };
}

afterEach(() => vi.useRealTimers());

describe("世界の状態と再接続", () => {
  it("同じイベントIDは一度だけ反映し、未知の種類を飛ばして順に進める", async () => {
    const { store, callbacks } = driver();
    const applied = vi.fn();
    store.onEvent(applied);
    store.start();
    await vi.waitFor(() => expect(callbacks()).toBeDefined());
    const stream = callbacks();
    stream?.open();
    stream?.event(event(1));
    stream?.event(event(1));
    stream?.event({ ...event(2, 1) });
    stream?.event({ ...event(3), event: { type: "future" } });
    stream?.event(event(4));
    expect(store.getSnapshot()).toMatchObject({ connection: "live", view: { lastSeq: 4, wallet: { coins: 4 } } });
    expect(applied).toHaveBeenCalledTimes(2);
    store.stop();
  });

  it("番号が飛んだら写しを取り直し、写しの番号からつなぎ直す", async () => {
    const { store, view, connect, callbacks, close } = driver();
    view
      .mockResolvedValueOnce(snapshot)
      .mockResolvedValueOnce({ ...snapshot, lastSeq: 3, wallet: { ...snapshot.wallet, coins: 3 } });
    store.start();
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    const old = callbacks();
    old?.open();
    old?.event(event(3));
    await vi.waitFor(() => expect(connect).toHaveBeenNthCalledWith(2, 3, expect.any(Object)));
    expect(close).toHaveBeenCalledTimes(1);
    old?.event(event(4));
    expect(store.getSnapshot().view?.wallet.coins).toBe(3);
    callbacks()?.open();
    callbacks()?.event(event(4));
    expect(store.getSnapshot().view?.lastSeq).toBe(4);
    store.stop();
  });

  it("切断後に間隔を空け、最後に受け取った番号を使う", async () => {
    vi.useFakeTimers();
    const { store, connect, callbacks } = driver();
    store.start();
    await vi.advanceTimersByTimeAsync(0);
    callbacks()?.open();
    callbacks()?.event(event(1));
    callbacks()?.disconnect();
    expect(store.getSnapshot().connection).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(249);
    expect(connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connect).toHaveBeenNthCalledWith(2, 1, expect.any(Object));
    callbacks()?.open();
    expect(store.getSnapshot().connection).toBe("live");
    store.stop();
  });

  it("偽の流れは指定時間まで待ち、停止した後の差分を流さない", async () => {
    vi.useFakeTimers();
    const delta = { agentId: AgentId.parse(id(4)), lineId: LineId.parse(id(5)), text: "途中" };
    const store = createWorldStore(
      createFakeStream(snapshot, [
        { atMs: 100, event: event(1) },
        { atMs: 200, delta },
      ]),
    );
    const onDelta = vi.fn();
    store.onDelta(onDelta);
    store.start();
    await vi.advanceTimersByTimeAsync(99);
    expect(store.getSnapshot().view?.lastSeq).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(store.getSnapshot().view?.lastSeq).toBe(1);
    store.stop();
    await vi.advanceTimersByTimeAsync(200);
    expect(onDelta).not.toHaveBeenCalled();
  });
});

it("命令の自動再送と手動再送に同じ冪等キーを使う", async () => {
  const command = vi
    .fn<GameTransport["command"]>()
    .mockRejectedValueOnce(new Error("切断"))
    .mockResolvedValue({ ok: true });
  const transaction = prepareCommand(
    { command },
    { type: "profile.set_call_name", callName: "社長" },
    {
      id: () => id(9),
      wait: async () => {},
    },
  );
  await expect(transaction.send()).resolves.toEqual({ ok: true });
  await expect(transaction.send()).resolves.toEqual({ ok: true });
  expect(command).toHaveBeenCalledTimes(3);
  const first: CommandEnvelope | undefined = command.mock.calls[0]?.[0];
  expect(command.mock.calls.every(([request]) => request === first && request.commandId === id(9))).toBe(true);
});

describe("航海記録と社員の出来事（T-098）", () => {
  const harbourView = WorldView.parse({
    ...snapshot,
    harbour: { works: [], consults: [], record: null },
    staff: { works: [], runs: [] },
  });
  const workId = "22222222-0000-4000-8000-000000000001";
  const runId = "33333333-0000-4000-8000-000000000001";
  const envelope = (seq: number, body: object) => EventEnvelope.parse({ id: id(seq), seq, at, v: 1, event: body });
  const record = {
    player: "汐見",
    phase: "harbour",
    welcome: true,
    source: "new",
    companies: [{ id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" }],
    furniture: [],
    released: 0,
    updatedAt: at,
  };
  const work = { id: workId, companyId: "studio", title: "朝市の案内", files: [], createdAt: at, updatedAt: at };
  const run = {
    id: runId,
    companyId: "studio",
    workId,
    state: "working",
    ask: "朝市の案内",
    reply: "",
    steps: [],
    log: [],
    startedAt: at,
    updatedAt: at,
  };
  const file = { workId, path: "朝市の案内.md", version: 1, chars: 12, updatedAt: at };

  it("記録・作品・頼み・ファイルの出来事を、写しを取り直さずに当てる", () => {
    let view = applyEvent(harbourView, envelope(1, { type: "harbour.record_changed", record }));
    expect(view.harbour?.record).toEqual(record);
    view = applyEvent(view, envelope(2, { type: "staff.work_changed", work }));
    view = applyEvent(view, envelope(3, { type: "staff.run_changed", run }));
    view = applyEvent(view, envelope(4, { type: "staff.file_changed", file }));
    view = applyEvent(view, envelope(5, { type: "staff.file_changed", file: { ...file, version: 2, chars: 20 } }));
    view = applyEvent(
      view,
      envelope(6, { type: "staff.run_changed", run: { ...run, state: "done", reply: "書きました。" } }),
    );
    expect(view.staff?.works).toEqual([{ ...work, files: [{ ...file, version: 2, chars: 20 }] }]);
    expect(view.staff?.runs).toEqual([{ ...run, state: "done", reply: "書きました。" }]);
    // 街に出した作品は、新しい作品として先頭に来る。
    const other = { ...work, id: "22222222-0000-4000-8000-000000000002", title: "運河の地図" };
    view = applyEvent(view, envelope(7, { type: "staff.work_changed", work: other }));
    view = applyEvent(view, envelope(8, { type: "staff.work_changed", work: { ...work, releasedAt: at } }));
    expect(view.staff?.works.map(({ title, releasedAt }) => [title, releasedAt])).toEqual([
      ["朝市の案内", at],
      ["運河の地図", undefined],
    ]);
    expect(view.lastSeq).toBe(8);
    expect(needsSnapshot(envelope(9, { type: "harbour.record_changed", record }))).toBe(false);
  });

  it("頼みの出来事は、話す画面のやりとり（log）ごと頼みを置き換える（T-099）", () => {
    const log = [
      { kind: "thought", text: "まず、作業場のファイルを見ます。", at },
      { kind: "tool", tool: "list_files", ok: true, at },
      { kind: "said", text: "見出しは短めに", heard: false, at },
    ];
    let view = applyEvent(harbourView, envelope(1, { type: "staff.run_changed", run: { ...run, log } }));
    expect(view.staff?.runs[0]?.log).toEqual(log);
    const heard = log.map((entry) => (entry.kind === "said" ? { ...entry, heard: true } : entry));
    view = applyEvent(view, envelope(2, { type: "staff.run_changed", run: { ...run, log: heard } }));
    expect(view.staff?.runs).toHaveLength(1);
    expect(view.staff?.runs[0]?.log.at(-1)).toEqual({ kind: "said", text: "見出しは短めに", heard: true, at });
    // T-099 より前の出来事（log なし）も読める。
    const { log: _old, ...before } = run;
    view = applyEvent(view, envelope(3, { type: "staff.run_changed", run: before }));
    expect(view.staff?.runs[0]?.log).toEqual([]);
  });

  it("港をつないでいない写しは、記録と社員の出来事で形を変えない", () => {
    const view = applyEvent(snapshot, envelope(1, { type: "harbour.record_changed", record }));
    expect(view).toEqual({ ...snapshot, lastSeq: 1 });
    expect(applyEvent(snapshot, envelope(2, { type: "staff.work_changed", work }))).not.toHaveProperty("staff");
  });
});
