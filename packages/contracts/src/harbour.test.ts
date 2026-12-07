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
const consultId = "00000000-0000-4000-8000-000000000091";
const turnId = "00000000-0000-4000-8000-000000000092";
const consult = {
  id: consultId,
  companyId: "studio",
  state: "open",
  exchanges: [
    {
      id: turnId,
      say: "小学生の娘の誕生日に、何か贈りたい",
      reply: "すてきですね。作品には子どもを登場させないので、港の動物たちのお話はどうでしょう。",
      question: { text: "どんな雰囲気にしますか？", options: ["明るく", "しっとり"], recommended: "明るく" },
      suggest: "easel",
      saidAt: "2026-12-08T01:00:00.000Z",
      repliedAt: "2026-12-08T01:00:06.000Z",
    },
  ],
  startedAt: "2026-12-08T01:00:00.000Z",
  updatedAt: "2026-12-08T01:00:06.000Z",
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

  it("社員に話す命令は、相談・発言の番号、会社、1〜600字の発言を受け、前後の空白を取る（T-091）", () => {
    const talk = { type: "harbour.talk", consultId, turnId, companyId: "studio" };
    expect(Command.parse({ ...talk, text: "  何か作ってみたい  " })).toMatchObject({ text: "何か作ってみたい" });
    expect(Command.safeParse({ ...talk, text: " " }).success).toBe(false);
    expect(Command.safeParse({ ...talk, text: "あ".repeat(601) }).success).toBe(false);
    expect(Command.safeParse({ ...talk, text: "港", turnId: "t1" }).success).toBe(false);
    expect(Command.safeParse({ ...talk, text: "港", companyId: "market" }).success).toBe(false);
    // 社員の返事や企画を、画面から申告させない。
    expect(Command.safeParse({ ...talk, text: "港", reply: "はい" }).success).toBe(false);
  });

  it("企画を受ける命令は、相談と作品の番号だけを受ける（企画の中身は申告させない）", () => {
    const accept = { type: "harbour.accept_plan", consultId, workId };
    expect(Command.safeParse(accept).success).toBe(true);
    expect(Command.safeParse({ ...accept, brief: "港" }).success).toBe(false);
    expect(Command.safeParse({ ...accept, workId: "w1" }).success).toBe(false);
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
    expect(WorldView.parse({ ...view, harbour: { works: [work], consults: [] } }).harbour?.works[0]?.title).toBe(
      "朝市の案内",
    );
  });

  it("harbour.consult_changed は相談の写しを運ぶ（T-091）", () => {
    expect(Event.safeParse({ type: "harbour.consult_changed", consult }).success).toBe(true);
    const [exchange] = consult.exchanges;
    const withExchange = (change: object) => ({ ...consult, exchanges: [{ ...exchange, ...change }] });
    const parse = (value: object) => Event.safeParse({ type: "harbour.consult_changed", consult: value }).success;
    expect(parse({ ...consult, state: "crisis", crisisText: "ここからは、役を離れて" })).toBe(true);
    expect(parse({ ...consult, state: "commissioned", workId })).toBe(true);
    expect(parse({ ...consult, state: "closed" })).toBe(false);
    expect(parse({ ...consult, notice: "crisis" })).toBe(false);
    expect(parse(withExchange({ suggest: "desk" }))).toBe(false);
    expect(parse(withExchange({ question: { text: "？", options: ["一つ"], recommended: "一つ" } }))).toBe(false);
    expect(parse(withExchange({ plan: { title: "港の動物たち", brief: "カモメと灯台守の短いお話" } }))).toBe(true);
  });
});
