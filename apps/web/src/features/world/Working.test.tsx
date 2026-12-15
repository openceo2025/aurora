import { fireEvent, render, screen } from "@testing-library/react";
import { StaffRunView } from "@aurora/contracts";
import { describe, expect, it, vi } from "vitest";
import { newTown, type Work } from "./game.ts";
import type { OnlineWork } from "./server.ts";
import { WorkingButton, WorkingList, workingNow } from "./Working.tsx";

// 社員がそれぞれ同時に働くとき、だれが何をしているかを見せる（T-104）。

const at = "2026-12-15T06:00:00.000Z";
const companies = [
  ...newTown().companies,
  { id: "west", name: "運河工房", agent: "カイ", face: "kai" as const, tone: "気さく" as const, preference: "" },
  { id: "quay", name: "波止場舎", agent: "凪", face: "nagi" as const, tone: "端的" as const, preference: "" },
];
const work = (id: string, company: string, title: string): Work => ({
  id,
  company,
  title,
  body: "",
  brief: title,
  kind: "text",
  released: false,
  notes: "",
  versions: [],
});
const run = (workId: string, state: "working" | "done", log: StaffRunView["log"] = []) =>
  StaffRunView.parse({
    id: crypto.randomUUID(),
    companyId: "studio",
    workId,
    state,
    ask: "作って",
    reply: "",
    steps: [],
    log,
    startedAt: at,
    updatedAt: at,
  });
const online = (runs: StaffRunView[], working: boolean): OnlineWork => ({ working, asking: false, files: [], runs });

const w1 = "11111111-0000-4000-8000-000000000001";
const w2 = "11111111-0000-4000-8000-000000000002";
const w3 = "11111111-0000-4000-8000-000000000003";
const works = [work(w1, "studio", "ねこのゲーム"), work(w2, "west", "買い物リスト"), work(w3, "quay", "朝の予定")];
const states = {
  [w1]: online(
    [run(w1, "working", [{ kind: "trial", trial: 1, path: "ねこ.html", version: 1, state: "running", errors: 0, at }])],
    true,
  ),
  [w2]: online([run(w2, "working")], true),
  [w3]: online([run(w3, "done")], false),
};

describe("働いている社員", () => {
  it("社員が進めている作品だけを、社員の名前といまの様子と一緒に並べる", () => {
    expect(workingNow(works, companies, states)).toEqual([
      { workId: w1, title: "ねこのゲーム", agent: "澪", company: "汐風制作室", line: "動かして確かめています" },
      { workId: w2, title: "買い物リスト", agent: "カイ", company: "運河工房", line: "作業しています" },
    ]);
  });

  it("数のボタンは、働いている社員がいるときだけ出る", () => {
    const opened = vi.fn();
    const { rerender } = render(<WorkingButton entries={workingNow(works, companies, states)} onOpen={opened} />);
    fireEvent.click(screen.getByRole("button", { name: "働いている社員 2人" }));
    expect(opened).toHaveBeenCalledOnce();
    rerender(<WorkingButton entries={[]} onOpen={opened} />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("一覧を押すと、その作品の社員と話す画面を開く。上限を伝える", () => {
    const talk = vi.fn();
    render(<WorkingList entries={workingNow(works, companies, states)} onTalk={talk} />);
    expect(screen.getByText("同時に働けるのは3人までです。押すと、その社員と話せます。")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /買い物リスト/ }));
    expect(talk).toHaveBeenCalledWith(w2);
    expect(screen.getByText("澪 · 動かして確かめています")).toBeTruthy();
  });
});
