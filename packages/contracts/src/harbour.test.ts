import { describe, expect, it } from "vitest";
import { Command } from "./commands.ts";
import { Event } from "./events.ts";
import {
  HarbourFace,
  HarbourView,
  harbourCast,
  harbourFurniture,
  harbourPlots,
  harbourReleaseCoins,
  harbourWelcomeCoins,
} from "./harbour.ts";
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
    expect(parse({ ...consult, state: "crisis" })).toBe(true);
    expect(parse({ ...consult, state: "commissioned", workId })).toBe(true);
    expect(parse({ ...consult, state: "closed" })).toBe(false);
    expect(parse({ ...consult, notice: "crisis" })).toBe(false);
    expect(parse(withExchange({ suggest: "desk" }))).toBe(false);
    expect(parse(withExchange({ question: { text: "？", options: ["一つ"], recommended: "一つ" } }))).toBe(false);
    expect(parse(withExchange({ plan: { title: "港の動物たち", brief: "カモメと灯台守の短いお話" } }))).toBe(true);
  });
});

describe("航海記録（T-098）", () => {
  const command = (value: object) => Command.safeParse(value).success;
  const studio = { id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" };
  const harbourImport = {
    player: "灯子",
    phase: "harbour",
    welcome: false,
    companies: [studio],
    furniture: ["telescope"],
    coins: 220,
    works: [
      {
        companyId: "studio",
        title: "朝市の案内",
        body: "朝市は土曜の朝6時から。",
        notes: "",
        released: true,
        versions: [{ title: "朝市", body: "下書き" }],
      },
    ],
  };
  const record = {
    player: "灯子",
    phase: "harbour",
    welcome: true,
    source: "new",
    companies: [{ ...studio, portrait: 2 }],
    furniture: [],
    released: 0,
    updatedAt: "2026-12-09T01:00:00.000Z",
  };

  it("進みの命令は、決まった項目だけを受ける。名前は20字まで、改行と制御文字なし", () => {
    expect(command({ type: "harbour.begin", player: "  灯子 " })).toBe(true);
    expect(command({ type: "harbour.begin", player: "a".repeat(21) })).toBe(false);
    expect(command({ type: "harbour.begin", player: "灯\n子" })).toBe(false);
    expect(command({ type: "harbour.listen" })).toBe(true);
    expect(command({ type: "harbour.listen", coins: 100 })).toBe(false);
    expect(command({ type: "harbour.choose", partner: "kai" })).toBe(true);
    expect(command({ type: "harbour.choose", partner: "ritsu-sensei" })).toBe(false);
    expect(command({ type: "harbour.found", name: "汐風制作室" })).toBe(true);
    expect(command({ type: "harbour.found", name: "" })).toBe(false);
  });

  it("会社・家具・社員の命令は、空地と家具の一覧と、字数の決まりを守る", () => {
    expect(command({ type: "harbour.build", plot: "west", name: "西運河企画室" })).toBe(true);
    expect(command({ type: "harbour.build", plot: "studio", name: "二つ目" })).toBe(false);
    expect(command({ type: "harbour.place", item: "archive" })).toBe(true);
    expect(command({ type: "harbour.place", item: "desk" })).toBe(false);
    const customize = { type: "harbour.customize", companyId: "studio", agent: "澪", face: "mio", tone: "穏やか" };
    expect(command({ ...customize, preference: "短く" })).toBe(true);
    expect(command({ ...customize, preference: "", portrait: null })).toBe(true);
    expect(command({ ...customize, preference: "", portrait: "data:image/webp;base64,AAAA" })).toBe(true);
    expect(command({ ...customize, preference: "", portrait: "data:image/png;base64,AAAA" })).toBe(false);
    expect(command({ ...customize, preference: "あ".repeat(181) })).toBe(false);
    expect(command({ ...customize, tone: "元気", preference: "" })).toBe(false);
  });

  it("取り込みは、進みに合った中身だけを受ける", () => {
    expect(command({ type: "harbour.import", record: harbourImport })).toBe(true);
    const variant = (change: object) => command({ type: "harbour.import", record: { ...harbourImport, ...change } });
    expect(variant({ companies: [] })).toBe(false);
    expect(variant({ companies: [studio, studio] })).toBe(false);
    expect(variant({ furniture: ["archive", "archive"] })).toBe(false);
    expect(variant({ coins: -1 })).toBe(false);
    expect(variant({ coins: 1.5 })).toBe(false);
    expect(variant({ works: [{ ...harbourImport.works[0], companyId: "west" }] })).toBe(false);
    expect(variant({ phase: "arrival", companies: [], furniture: [], coins: 0, works: [] })).toBe(true);
    expect(variant({ phase: "arrival", companies: [], furniture: [], coins: 10, works: [] })).toBe(false);
    expect(variant({ phase: "founding", companies: [], furniture: [], coins: 0, works: [] })).toBe(false);
    expect(variant({ phase: "founding", partner: "nagi", companies: [], furniture: [], coins: 0, works: [] })).toBe(
      true,
    );
  });

  it("作品を街に出す命令と、記録と作品の出来事", () => {
    expect(command({ type: "staff.release", workId })).toBe(true);
    expect(command({ type: "staff.release", workId, coins: 120 })).toBe(false);
    expect(Event.safeParse({ type: "harbour.record_changed", record }).success).toBe(true);
    expect(Event.safeParse({ type: "harbour.record_changed", record: { ...record, phase: "legacy" } }).success).toBe(
      false,
    );
    const staffWork = {
      id: workId,
      companyId: "studio",
      title: "朝市の案内",
      files: [],
      releasedAt: "2026-12-09T01:00:00.000Z",
      createdAt: "2026-12-09T00:00:00.000Z",
      updatedAt: "2026-12-09T01:00:00.000Z",
    };
    expect(Event.safeParse({ type: "staff.work_changed", work: staffWork }).success).toBe(true);
  });

  it("写しの記録は、まだなければ null、つながない環境では省ける", () => {
    const view = { works: [], consults: [] };
    expect(HarbourView.parse({ ...view, record: null }).record).toBeNull();
    expect(HarbourView.parse(view).record).toBeUndefined();
    expect(HarbourView.parse({ ...view, record }).record?.companies[0]?.portrait).toBe(2);
  });

  it("決まりの数は、端末の港と同じ", () => {
    expect(harbourPlots.west).toEqual({ cost: 120, released: 1, face: "ritsu" });
    expect(harbourFurniture.archive).toMatchObject({ cost: 40, released: 1, companies: 2 });
    expect(Object.keys(harbourCast).sort()).toEqual([...HarbourFace.options].sort());
    expect([harbourWelcomeCoins, harbourReleaseCoins]).toEqual([100, 120]);
  });
});
