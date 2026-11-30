import { describe, expect, it } from "vitest";
import { transition, type IslandFile } from "./files.ts";
const at = "2026-11-29T23:00:00.000Z";

describe("航海記録の世代と序章", () => {
  it("消した世代の書き込みで、空のファイルも同じ名前の新しいファイルも変更できない", () => {
    const start = { type: "start", player: " あかり " } as const;
    const old = transition(null, null, start, at, "old")!;
    expect(old).toMatchObject({ player: "あかり" });
    const empty = transition(old, "old", { type: "erase" }, at, "");
    expect(() => transition(empty, "old", { type: "listen" }, at, "")).toThrow("入れ替わりました");
    const replacement = transition(empty, null, start, at, "new");
    expect(() => transition(replacement, "old", { type: "erase" }, at, "")).toThrow("入れ替わりました");
    expect(() => transition(replacement, null, start, at, "other")).toThrow("入れ替わりました");
  });
  it("名前の欠落・章の飛ばし・二重設立を拒み、相棒を選び直せる", () => {
    expect(() => transition(null, null, { type: "start", player: "  " }, at, "now")).toThrow("名前を入力");
    const start: IslandFile = { phase: "arrival", token: "now", savedAt: at, player: "椿" };
    const act = (file: IslandFile | null, change: Parameters<typeof transition>[2]) =>
      transition(file, "now", change, at, "")!;
    expect(() => act(start, { type: "found", name: "初日社" })).toThrow("進み具合");
    const choice = act(start, { type: "listen" });
    const first = act(choice, { type: "choose", partner: "kai" });
    const again = act(first, { type: "reconsider" });
    const second = act(again, { type: "choose", partner: "mio" });
    const town = act(second, { type: "found", name: "初日社" });
    expect(town).toMatchObject({
      phase: "harbour",
      player: "椿",
      town: { companies: [{ name: "初日社", agent: "澪" }] },
    });
    expect(() => act(town, { type: "found", name: "初日社" })).toThrow("進み具合");
  });
});
