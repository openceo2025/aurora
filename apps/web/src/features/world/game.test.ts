import { describe, it, expect } from "vitest";
import { applyMove, balance, newTown, releasedCount, townSchema, type Town } from "./game.ts";
function idea(initial: Town, id: string, company = "studio"): Town {
  return applyMove(initial, { kind: "idea", id, company, brief: "運河に届く青い手紙" });
}
function release(initial: Town, id: string): Town {
  return applyMove(idea(initial, id), { kind: "release", id });
}
describe("港の仕事とコイン", () => {
  it("机を買わずに作品を街に出せる。重複の企画・街に出す・設立は一度だけ反映する", () => {
    const fresh = newTown();
    const draft = idea(fresh, "a");
    expect(draft.works[0]).toMatchObject({ kind: "text", released: false, versions: [] });
    expect(idea(draft, "a")).toBe(draft);
    expect(() => applyMove(draft, { kind: "build", id: "west", name: "西社" })).toThrow("街に出す");
    const edited = applyMove(draft, { kind: "edit", id: "a", title: "青い手紙", body: "運河の朝に届いた。" });
    expect(edited.works[0]).toMatchObject({ title: "青い手紙", body: "運河の朝に届いた。", versions: [] });
    const first = applyMove(edited, { kind: "release", id: "a" });
    expect(balance(first)).toBe(220);
    expect(first.ledger.at(-1)?.label).toBe("「青い手紙」を街に出したお祝い");
    expect(applyMove(first, { kind: "release", id: "a" })).toBe(first);
    const west = applyMove(first, { kind: "build", id: "west", name: "西社" });
    expect(balance(west)).toBe(100);
    expect(applyMove(west, { kind: "build", id: "west", name: "別名" })).toBe(west);
    expect(fresh.companies).toHaveLength(1);
  });
  it("資金不足で台帳を変えず、4社とそれぞれの社員を再読できる", () => {
    let state = release(newTown(), "a");
    state = applyMove(state, { kind: "build", id: "west", name: "西社" });
    state = applyMove(state, { kind: "tool", id: "archive" });
    state = applyMove(state, { kind: "tool", id: "telescope" });
    state = release(state, "b");
    const short = state;
    expect(() => applyMove(state, { kind: "build", id: "quay", name: "東社" })).toThrow("コイン");
    expect(balance(short)).toBe(150);
    state = release(state, "c");
    state = applyMove(state, { kind: "build", id: "quay", name: "東社" });
    state = release(release(state, "d"), "e");
    state = applyMove(state, { kind: "build", id: "hill", name: "丘社" });
    expect(townSchema.parse(state).companies.map((c) => c.name)).toEqual(["汐風制作室", "西社", "東社", "丘社"]);
    expect(releasedCount(state)).toBe(5);
  });
  it("望遠鏡を最初の作品を街に出したあと一度だけ置ける", () => {
    const fresh = newTown();
    expect(townSchema.parse({ ...fresh, telescope: undefined }).telescope).toBe(false);
    expect(() => applyMove(fresh, { kind: "tool", id: "telescope" })).toThrow("街に出す");
    const before = release(fresh, "first");
    const next = applyMove(before, { kind: "tool", id: "telescope" });
    expect(balance(next)).toBe(balance(before) - 30);
    expect(applyMove(next, { kind: "tool", id: "telescope" })).toBe(next);
    expect(() => applyMove({ ...before, ledger: [] }, { kind: "tool", id: "telescope" })).toThrow("コイン");
  });
  it("既に創業者に選んだ社員を同じ街に二度配属しない", () => {
    const town = release(newTown(), "first");
    town.companies[0]!.face = "ritsu";
    const built = applyMove(town, { kind: "build", id: "west", name: "企画室" });
    expect(built.companies[1]?.face).not.toBe("ritsu");
  });
  it("街に出した作品は資料棚があるときだけ直せ、前の版を残す。別会社の資料と口調は独立して残る", () => {
    const west = applyMove(release(newTown(), "a"), { kind: "build", id: "west", name: "西社" });
    expect(() => applyMove(west, { kind: "edit", id: "a", title: "第2版", body: "窓際の名。" })).toThrow("資料棚");
    const archive = applyMove(west, { kind: "tool", id: "archive" });
    const updated = applyMove(archive, { kind: "edit", id: "a", title: "第2版", body: "窓際に差出人の名を見つけた。" });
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
    expect(changed.works[0]?.versions[0]?.body).toBe("運河に届く青い手紙");
    expect(changed.works[0]?.notes).toBe("");
    expect(changed.works[1]?.notes).toBe("西社の資料");
    expect(changed.companies[0]?.agent).toBe("澪");
    expect(changed.companies[1]?.greeting).toBe("次の一枚を考えよう");
  });
});

describe("2026-12-07 までの記録（本の形）を読み替える", () => {
  const legacy = {
    version: 1,
    companies: [{ id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" }],
    works: [
      {
        id: "riddle",
        company: "studio",
        brief: "灯台の謎",
        title: "灯台の謎",
        body: "三度またたく灯は何を告げる？",
        answer: "三",
        format: "謎解き",
        printed: true,
        notes: "メモ",
        editions: [{ title: "初版", body: "灯は何度またたく？", answer: "二" }],
      },
      {
        id: "cards",
        company: "studio",
        brief: "波止場の色",
        title: "波止場の色",
        body: "青、白、錆の赤。",
        answer: "",
        format: "絵札",
        printed: false,
        notes: "",
        editions: [],
      },
    ],
    ledger: [
      { id: "welcome", label: "開業支度金", amount: 100 },
      { id: "press", label: "制作道具", amount: -20 },
      { id: "issue-riddle", label: "刊行祝い「灯台の謎」", amount: 120 },
    ],
    press: true,
    archive: true,
    telescope: true,
    welcome: false,
  };

  it("作品・コイン・会社・設備を失わずに、新しい形で開ける", () => {
    const town = townSchema.parse(legacy);
    expect(town.version).toBe(2);
    expect(town).not.toHaveProperty("press");
    expect(town.works[0]).toEqual({
      id: "riddle",
      company: "studio",
      brief: "灯台の謎",
      kind: "text",
      title: "灯台の謎",
      body: "三度またたく灯は何を告げる？\n\n答え：三",
      released: true,
      notes: "メモ",
      versions: [{ title: "初版", body: "灯は何度またたく？\n\n答え：二" }],
    });
    expect(town.works[1]).toMatchObject({ kind: "text", body: "青、白、錆の赤。", released: false, versions: [] });
    expect(balance(town)).toBe(200);
    expect(town.ledger).toEqual(legacy.ledger);
    expect({ archive: town.archive, telescope: town.telescope, welcome: town.welcome }).toEqual({
      archive: true,
      telescope: true,
      welcome: false,
    });
  });

  it("読み替えた街でも、街に出した作品は二度祝われず、続きの作品を街に出せる", () => {
    const town = townSchema.parse({ ...legacy, press: false });
    expect(applyMove(town, { kind: "release", id: "riddle" })).toBe(town);
    const next = applyMove(town, { kind: "release", id: "cards" });
    expect(balance(next)).toBe(320);
    expect(townSchema.parse(next)).toEqual(next);
  });

  it("答えを足しても本文は1600字に収める", () => {
    const long = { ...legacy.works[0]!, body: "あ".repeat(1600), answer: "灯台" };
    const town = townSchema.parse({ ...legacy, works: [long] });
    const body = town.works[0]!.body;
    expect(body.length).toBe(1600);
    expect(body.endsWith("\n\n答え：灯台")).toBe(true);
  });
});
