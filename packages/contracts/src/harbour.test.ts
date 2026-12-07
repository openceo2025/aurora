import { describe, expect, it } from "vitest";
import { Command } from "./commands.ts";
import { Event } from "./events.ts";
import { WorldView } from "./world.ts";

const workId = "00000000-0000-4000-8000-000000000081";
const work = {
  id: workId,
  companyId: "studio",
  kind: "text",
  brief: "朝市の案内",
  state: "drafted",
  title: "朝市の案内",
  body: "朝市は灯台の下で、日の出から開きます。",
  requestedAt: "2026-12-06T01:00:00.000Z",
  draftedAt: "2026-12-06T01:00:05.000Z",
};

describe("汐灯港の命令", () => {
  it("依頼は、会社・種類・1〜1600字の依頼文を受け、前後の空白を取る", () => {
    const command = { type: "harbour.commission", workId, companyId: "studio", kind: "text" };
    expect(Command.parse({ ...command, brief: "  港の朝  " })).toMatchObject({ brief: "港の朝" });
    expect(Command.safeParse({ ...command, brief: " " }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "あ".repeat(1601) }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "港", kind: "image" }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "港", companyId: "market" }).success).toBe(false);
    expect(Command.safeParse({ ...command, brief: "港", workId: "w1" }).success).toBe(false);
  });

  it("編集は、題名1〜42字・本文1〜1600字", () => {
    const edit = { type: "harbour.edit", workId, title: "題", body: "本文" };
    expect(Command.safeParse(edit).success).toBe(true);
    expect(Command.safeParse({ ...edit, title: "あ".repeat(43) }).success).toBe(false);
    expect(Command.safeParse({ ...edit, body: "" }).success).toBe(false);
  });

  it("本の形の命令（形式・答え・刊行）は通らない", () => {
    const commission = { type: "harbour.commission", workId, companyId: "studio", kind: "text", brief: "港" };
    expect(Command.safeParse({ ...commission, format: "謎解き" }).success).toBe(false);
    expect(Command.safeParse({ type: "harbour.edit", workId, title: "題", body: "本文", answer: "三" }).success).toBe(
      false,
    );
    expect(Command.safeParse({ type: "harbour.shelve", workId }).success).toBe(false);
    expect(Command.safeParse({ type: "harbour.release", bookId: workId }).success).toBe(false);
  });

  it("コインや残高を持つ命令は通らない（端末の申告を受けない）", () => {
    expect(Command.safeParse({ type: "harbour.release", workId }).success).toBe(true);
    expect(Command.safeParse({ type: "harbour.release", workId, coins: 5000 }).success).toBe(false);
    expect(
      Command.safeParse({
        type: "harbour.commission",
        workId,
        companyId: "studio",
        kind: "text",
        brief: "港",
        ledger: [{ id: "welcome", amount: 100 }],
      }).success,
    ).toBe(false);
  });
});

describe("汐灯港の出来事と写し", () => {
  it("harbour.work_changed は作品の写しを運ぶ", () => {
    expect(Event.safeParse({ type: "harbour.work_changed", work }).success).toBe(true);
    expect(Event.safeParse({ type: "harbour.work_changed", work: { ...work, state: "shelved" } }).success).toBe(false);
    expect(Event.safeParse({ type: "harbour.work_changed", work: { ...work, kind: "小冊子" } }).success).toBe(false);
  });

  it("写しの harbour は省ける", () => {
    const view = {
      v: 1,
      profile: { userId: workId, displayName: "", accepted: true, monthlySpendCapYen: 0 },
      wallet: { milliEnergy: 0, coins: 0, planId: "free", talksLeftToday: 0, voicedLinesLeftToday: 0 },
      homes: [],
      lastSeq: 0,
      serverTime: "2026-12-06T01:00:00.000Z",
    };
    expect(WorldView.safeParse(view).success).toBe(true);
    expect(WorldView.parse({ ...view, harbour: { works: [work] } }).harbour?.works[0]?.title).toBe("朝市の案内");
  });
});
