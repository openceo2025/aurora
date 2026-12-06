import { describe, expect, it } from "vitest";
import { Command } from "./commands.ts";
import { Event } from "./events.ts";
import { WorldView } from "./world.ts";

const bookId = "00000000-0000-4000-8000-000000000081";
const book = {
  id: bookId,
  companyId: "studio",
  format: "謎解き",
  brief: "灯台の謎",
  state: "drafted",
  title: "灯台の謎",
  body: "灯は三度またたく。",
  answer: "三",
  requestedAt: "2026-12-06T01:00:00.000Z",
  draftedAt: "2026-12-06T01:00:05.000Z",
};

describe("汐灯港の命令", () => {
  it("依頼は、会社・形式・1〜1600字の依頼文を受け、前後の空白を取る", () => {
    const command = { type: "harbour.commission", bookId, companyId: "studio", format: "小冊子" };
    expect(Command.parse({ ...command, brief: "  港の朝  " })).toMatchObject({ brief: "港の朝" });
    expect(Command.safeParse({ ...command, brief: " " }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "あ".repeat(1601) }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "港", format: "長編" }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "港", companyId: "market" }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "港", bookId: "w1" }).success).toBe(false);
  });

  it("編集は、題名1〜42字・本文1〜1600字・答え80字まで", () => {
    const edit = { type: "harbour.edit", bookId, title: "題", body: "本文", answer: "" };
    expect(Command.safeParse(edit).success).toBe(true);
    expect(Command.safeParse({ ...edit, title: "あ".repeat(43) }).success).toBe(false);
    expect(Command.safeParse({ ...edit, body: "" }).success).toBe(false);
    expect(Command.safeParse({ ...edit, answer: "あ".repeat(81) }).success).toBe(false);
  });

  it("コインや残高を持つ命令は通らない（端末の申告を受けない）", () => {
    expect(Command.safeParse({ type: "harbour.shelve", bookId }).success).toBe(true);
    expect(Command.safeParse({ type: "harbour.shelve", bookId, coins: 5000 }).success).toBe(false);
    expect(
      Command.safeParse({
        type: "harbour.commission",
        bookId,
        companyId: "studio",
        format: "絵札",
        brief: "港",
        ledger: [{ id: "welcome", amount: 100 }],
      }).success,
    ).toBe(false);
  });
});

describe("汐灯港の出来事と写し", () => {
  it("harbour.book_changed は本の写しを運ぶ", () => {
    expect(Event.safeParse({ type: "harbour.book_changed", book }).success).toBe(true);
    expect(Event.safeParse({ type: "harbour.book_changed", book: { ...book, state: "printed" } }).success).toBe(false);
  });

  it("写しの harbour は省ける", () => {
    const view = {
      v: 1,
      profile: { userId: bookId, displayName: "", accepted: true, monthlySpendCapYen: 0 },
      wallet: { milliEnergy: 0, coins: 0, planId: "free", talksLeftToday: 0, voicedLinesLeftToday: 0 },
      homes: [],
      lastSeq: 0,
      serverTime: "2026-12-06T01:00:00.000Z",
    };
    expect(WorldView.safeParse(view).success).toBe(true);
    expect(WorldView.parse({ ...view, harbour: { books: [book] } }).harbour?.books[0]?.title).toBe("灯台の謎");
  });
});
