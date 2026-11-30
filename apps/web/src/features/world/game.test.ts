import { describe, it, expect } from "vitest";
import { applyMove, balance, newTown, townSchema, type Town } from "./game.ts";
function idea(initial: Town, id: string, company = "studio"): Town {
  return applyMove(initial, { kind: "idea", id, company, brief: "運河に届く青い手紙", format: "小冊子" });
}
function print(initial: Town, id: string): Town {
  return applyMove(applyMove(idea(initial, id), { kind: "tool", id: "press" }), { kind: "shelve", id });
}
describe("港の仕事とコイン", () => {
  it("第一号の条件を満たし、重複依頼・刊行・道具購入・設立を一度だけ反映する", () => {
    const fresh = newTown();
    expect(() => applyMove(fresh, { kind: "tool", id: "press" })).toThrow();
    const draft = idea(fresh, "a");
    expect(idea(draft, "a")).toBe(draft);
    expect(() => applyMove(draft, { kind: "build", id: "west", name: "西社" })).toThrow();
    const first = print(fresh, "a");
    expect(balance(first)).toBe(200);
    expect(applyMove(first, { kind: "shelve", id: "a" })).toBe(first);
    expect(applyMove(first, { kind: "tool", id: "press" })).toBe(first);
    const west = applyMove(first, { kind: "build", id: "west", name: "西社" });
    expect(balance(west)).toBe(80);
    expect(applyMove(west, { kind: "build", id: "west", name: "別名" })).toBe(west);
    expect(fresh.companies).toHaveLength(1);
  });
  it("資金不足で台帳を変えず、4社とそれぞれの社員を再読できる", () => {
    let state = print(newTown(), "a");
    state = applyMove(state, { kind: "build", id: "west", name: "西社" });
    state = applyMove(state, { kind: "tool", id: "archive" });
    state = print(state, "b");
    expect(() => applyMove(state, { kind: "build", id: "quay", name: "東社" })).toThrow("コイン");
    const previous = state;
    state = print(state, "c");
    state = applyMove(state, { kind: "build", id: "quay", name: "東社" });
    state = print(print(state, "d"), "e");
    state = applyMove(state, { kind: "build", id: "hill", name: "丘社" });
    expect(townSchema.parse(state).companies.map((c) => c.name)).toEqual(["汐風制作室", "西社", "東社", "丘社"]);
    expect(balance(previous)).toBe(160);
  });
  it("望遠鏡を初刊行後に一度だけ購入でき、旧版の部屋に家具を増やさない", () => {
    const fresh = newTown();
    expect(townSchema.parse({ ...fresh, telescope: undefined }).telescope).toBe(false);
    expect(() => applyMove(fresh, { kind: "tool", id: "telescope" })).toThrow("刊行");
    const before = print(fresh, "book");
    const next = applyMove(before, { kind: "tool", id: "telescope" });
    expect(balance(next)).toBe(balance(before) - 30);
    expect(applyMove(next, { kind: "tool", id: "telescope" })).toBe(next);
    expect(() => applyMove({ ...before, ledger: [] }, { kind: "tool", id: "telescope" })).toThrow("コイン");
  });
  it("既に創業者に選んだ社員を同じ街に二度配属しない", () => {
    const town = print(newTown(), "first");
    town.companies[0]!.face = "ritsu";
    const built = applyMove(town, { kind: "build", id: "west", name: "印刷所" });
    expect(built.companies[1]?.face).not.toBe("ritsu");
  });
  it("別会社の資料・旧稿・口調を独立して復元する", () => {
    const west = applyMove(print(newTown(), "a"), { kind: "build", id: "west", name: "西社" });
    const archive = applyMove(west, { kind: "tool", id: "archive" });
    const updated = applyMove(archive, {
      kind: "edit",
      id: "a",
      title: "第2版",
      body: "窓際に差出人の名を見つけた。",
      answer: "",
    });
    const next = applyMove(idea(updated, "b", "west"), { kind: "note", id: "b", text: "西社の資料" });
    const changed = applyMove(next, {
      kind: "custom",
      id: "west",
      agent: "編集長",
      face: "ren",
      tone: "端的",
      preference: "一文ずつ",
      greeting: "次の一枚を考えよう",
    });
    expect(changed.works[0]?.editions[0]?.body).toBe("運河に届く青い手紙");
    expect(changed.works[0]?.notes).toBe("");
    expect(changed.works[1]?.notes).toBe("西社の資料");
    expect(changed.companies[0]?.agent).toBe("澪");
    expect(changed.companies[1]?.greeting).toBe("次の一枚を考えよう");
  });
  it("古い保存データの社員設定を読み、未完成の謎解きは刊行できない", () => {
    expect(townSchema.parse(newTown()).companies[0]?.portrait).toBeUndefined();
    const draft = applyMove(newTown(), { kind: "idea", id: "p", company: "studio", brief: "問い", format: "謎解き" });
    expect(() => applyMove(applyMove(draft, { kind: "tool", id: "press" }), { kind: "shelve", id: "p" })).toThrow(
      "答え",
    );
  });
});
