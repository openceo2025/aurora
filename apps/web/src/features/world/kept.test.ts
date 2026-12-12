import type { StaffKept, StaffKeptSave } from "@aurora/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKeeper } from "./kept.ts";

// アプリに書いたことを送る順番（T-119）。

const work = "3b3b3b3b-0000-4000-8000-000000000001";
const items = (value: string): StaffKept => [["items", value]];

function setup() {
  const saves: StaffKeptSave[] = [];
  let reply: () => Promise<"done" | "refused"> = async () => "done";
  const erase = vi.fn<() => Promise<void>>(async () => undefined);
  const keeper = createKeeper({
    save(_workId, save) {
      saves.push(save);
      return reply();
    },
    erase,
  });
  const values = () => saves.map(({ entries }) => entries[0]?.[1]);
  return { keeper, saves, values, erase, answer: (next: typeof reply) => (reply = next) };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("書いたことを送る", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("書いたらすぐ送り、続けて書いた分は、いちばん新しいものだけを1秒以内に送る", async () => {
    const { keeper, saves, values } = setup();
    for (const value of ["1", "2", "3"]) keeper.put(work, items(value));
    expect(values()).toEqual(["1"]);
    expect(keeper.state(work)).toBe("saving");
    await pass(1000);
    expect(values()).toEqual(["1", "3"]);
    expect(saves[1]!.seq).toBeGreaterThan(saves[0]!.seq);
    expect(keeper.state(work)).toBe("saved");
  });

  it("つながらなければ待っていると知らせ、つながったら、いちばん新しいものを送る", async () => {
    const { keeper, values, answer } = setup();
    const heard = vi.fn<() => void>();
    keeper.subscribe(heard);
    answer(() => Promise.reject(new Error("切れた")));
    keeper.put(work, items("1"));
    await pass(0);
    expect(keeper.state(work)).toBe("waiting");
    expect(heard).toHaveBeenCalled();
    keeper.put(work, items("2"));
    answer(async () => "done");
    keeper.flush();
    await pass(0);
    expect([values(), keeper.state(work)]).toEqual([["1", "2"], "saved"]);
  });

  it("つながるまで、自分で送り直す。断られたものは、送り直さない", async () => {
    const { keeper, values, answer } = setup();
    answer(() => Promise.reject(new Error("切れた")));
    keeper.put(work, items("1"));
    await pass(3000);
    expect(values()).toEqual(["1", "1"]);
    answer(async () => "refused");
    await pass(3000);
    expect(keeper.state(work)).toBe("refused");
    await pass(10_000);
    expect(values()).toHaveLength(3);
  });

  it("画面が隠れるときは、前の返事を待たずに送る。新しいほうが届かなければ、送り直す", async () => {
    const { keeper, values, answer } = setup();
    let arrive: (result: "done") => void = () => undefined;
    answer(() => new Promise((resolve) => (arrive = resolve)));
    keeper.put(work, items("1"));
    keeper.put(work, items("2"));
    answer(() => Promise.reject(new Error("切れた")));
    keeper.flush();
    expect(values()).toEqual(["1", "2"]);
    await pass(0);
    answer(async () => "done");
    arrive("done");
    await pass(3000);
    expect([values(), keeper.state(work)]).toEqual([["1", "2", "2"], "saved"]);
  });

  it("消すときは、送っている途中のものを待ってから消し、送り残しは送らない", async () => {
    const { keeper, values, erase, answer } = setup();
    let arrive: (result: "done") => void = () => undefined;
    answer(() => new Promise((resolve) => (arrive = resolve)));
    keeper.put(work, items("1"));
    keeper.put(work, items("2"));
    const erased = keeper.erase(work);
    keeper.put(work, items("3"));
    await pass(100);
    expect(erase).not.toHaveBeenCalled();
    arrive("done");
    await pass(5000);
    await erased;
    expect([erase.mock.calls.length, values(), keeper.state(work)]).toEqual([1, ["1"], "saved"]);
  });

  it("消せなかったら、送り残しはあとで送る", async () => {
    const { keeper, values, erase, answer } = setup();
    answer(() => Promise.reject(new Error("切れた")));
    keeper.put(work, items("1"));
    await pass(0);
    erase.mockRejectedValueOnce(new Error("切れた"));
    await expect(keeper.erase(work)).rejects.toThrow();
    answer(async () => "done");
    await pass(3000);
    expect([values(), keeper.state(work)]).toEqual([["1", "1"], "saved"]);
  });
});
