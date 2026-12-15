import { act, render, screen } from "@testing-library/react";
import { StaffRunView, staffPageSandbox, type Command } from "@aurora/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HiddenTrials } from "./Trial.tsx";

// 社員が作ったものを、動かして確かめる枠（T-103）。何を動かし、何をサーバーに返すか。

const at = "2026-12-12T03:00:00.000Z";
const runId = "5a5a5a5a-0000-4000-8000-000000000001";
const workId = "3b3b3b3b-0000-4000-8000-000000000001";
const run = (trial: number, state: "running" | "tried", runState = "working") =>
  StaffRunView.parse({
    id: runId,
    companyId: "studio",
    workId,
    state: runState,
    ...(runState === "stopped" ? { stopReason: "user" } : {}),
    ask: "ゲームを作って",
    reply: "",
    steps: [],
    log: [{ kind: "trial", trial, path: "ゲーム.html", version: trial, state, errors: 0, at }],
    startedAt: at,
    updatedAt: at,
  });

const frame = () => screen.queryByTitle<HTMLIFrameElement>("ゲーム.htmlを試しに動かす枠");
const post = (data: unknown, source: Window | null | undefined = frame()?.contentWindow) =>
  act(() => void window.dispatchEvent(new MessageEvent("message", { source: source ?? null, data })));
const look = { text: "星ひろい", buttons: ["はじめる"] };
const error = { message: "ReferenceError: stars is not defined", line: 5 };

describe("動かして確かめる枠", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function show(first = run(1, "running")) {
    const sent: Command[] = [];
    const element = (next: StaffRunView) => (
      <HiddenTrials
        runs={[next]}
        send={async (command) => {
          sent.push(command);
          throw new Error("切れた");
        }}
      />
    );
    const view = render(element(first));
    return { sent, update: (next: StaffRunView) => view.rerender(element(next)) };
  }

  it("頼まれた版を、開く画面と同じ隔離で動かし、エラーと画面の様子を、1回だけ返す", () => {
    const { sent, update } = show();
    expect(frame()?.getAttribute("src")).toMatch(new RegExp(`^/api/staff/works/${workId}/page\\?.*&v=1&trial=1$`));
    const allowed = frame()?.getAttribute("sandbox")?.split(" ") ?? [];
    // 開く画面の許しから、窓（alert など）だけを外したもの。
    expect(staffPageSandbox.split(" ").filter((one) => !allowed.includes(one))).toEqual(["allow-modals"]);
    expect(allowed).not.toContain("allow-same-origin");
    post({ kind: "running" });
    post({ kind: "error", error });
    post({ kind: "kept", entries: [["best", "9"]] });
    // ほかの窓から来たものと、形の違うものは、受けない。
    post({ kind: "tried", opened: look, after: look }, window);
    post({ kind: "tried", opened: look });
    expect(sent).toEqual([]);
    post({ kind: "tried", opened: look, pressed: "はじめる", after: look });
    post({ kind: "tried", opened: look, after: look });
    act(() => void vi.advanceTimersByTime(60_000));
    const report = { errors: [error], screens: { opened: look, pressed: "はじめる", after: look } };
    expect(sent).toEqual([{ type: "staff.tried", runId, trial: 1, report }]);

    // 直した版は、別の枠で、はじめから動かす。
    const before = frame();
    update(run(2, "running"));
    expect(frame()).not.toBe(before);
    expect(frame()?.getAttribute("src")).toContain("v=2");
    update(run(2, "tried"));
    expect(frame()).toBeNull();
  });

  it("触りながら見た途中の様子を、そのままサーバーへ渡す（T-122）", () => {
    const { sent } = show();
    const moments = [
      { at: 3, did: "最初のボタンを押して待った", changed: true, text: "魚 1" },
      { at: 9.5, did: "何もせず待った", changed: false, text: "魚 1" },
    ];
    post({ kind: "running" });
    post({ kind: "tried", opened: look, pressed: "はじめる", after: look, moments });
    const report = { errors: [], screens: { opened: look, pressed: "はじめる", after: look, moments } };
    expect(sent).toEqual([{ type: "staff.tried", runId, trial: 1, report }]);
  });

  it("動き始めたあと、様子が返らなければ、出たエラーだけを返す。動き始めなければ、何も返さない", () => {
    const { sent, update } = show();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(sent).toEqual([]);
    post({ kind: "running" });
    post({ kind: "error", error });
    act(() => void vi.advanceTimersByTime(19_000));
    expect(sent).toEqual([]);
    act(() => void vi.advanceTimersByTime(1_000));
    expect(sent).toEqual([{ type: "staff.tried", runId, trial: 1, report: { errors: [error] } }]);
    update(run(2, "running", "stopped"));
    expect(frame()).toBeNull();
  });

  it("Aurora の画面が隠れている間は動かさず、見えたら、はじめから動かす", () => {
    const { sent } = show();
    post({ kind: "running" });
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(frame()).toBeNull();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(sent).toEqual([]);
    state.mockReturnValue("visible");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    expect(frame()).not.toBeNull();
  });
});
