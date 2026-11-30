import { z } from "zod";

export const castIds = ["mio", "kai", "ritsu", "nagi", "ren"] as const;
export type CastId = (typeof castIds)[number];
export const cast = {
  kai: { name: "カイ", role: "企画・製本", tone: "気さく" },
  mio: { name: "澪", role: "企画・装丁", tone: "穏やか" },
  ritsu: { name: "航", role: "編集・印刷", tone: "気さく" },
  nagi: { name: "凪", role: "絵と彩色", tone: "端的" },
  ren: { name: "蓮", role: "設計・制作", tone: "穏やか" },
} as const;
export const openingWords: Record<CastId, string> = {
  mio: "見てください。窓からの光で、紙の色がよく分かります。ここで最初の一冊の装丁を考えませんか。",
  kai: "床がきしむな。いい音だ。今は何もないけど、いつかこの部屋から船いっぱいの本を送り出そう。",
  ritsu: "声が響くね。印刷機を入れたら、どんな音になるだろう。まずは一枚、ここで刷るものを決めようか。",
  nagi: "壁も床も、まだまっさら。窓から見える海の青、忘れないうちに描きたい。最初は何を作る？",
  ren: "この窓、港をひと目で見渡せますね。机を置く場所はあとで測るとして、まず二人の最初の仕事を決めましょう。",
};
export const plots = [
  {
    id: "west",
    name: "運河西の空地",
    district: "運河西通り",
    x: 269,
    y: 474,
    width: 170,
    worker: { x: 402, y: 533 },
    cost: 120,
    books: 1,
    face: "ritsu",
    idea: "西運河編集社",
  },
  {
    id: "quay",
    name: "波止場の空地",
    district: "東波止場",
    x: 1204,
    y: 677,
    width: 182,
    worker: { x: 1342, y: 720 },
    cost: 180,
    books: 2,
    face: "nagi",
    idea: "波止場図案社",
  },
  {
    id: "hill",
    name: "丘の空地",
    district: "風見の丘",
    x: 1281,
    y: 343,
    width: 172,
    worker: { x: 1422, y: 398 },
    cost: 240,
    books: 3,
    face: "ren",
    idea: "風見工房",
  },
] as const;
export const spots = {
  studio: { x: 961, y: 528, width: 240, height: 210, label: "汐風制作室" },
  bookshop: { x: 573, y: 556, width: 236, height: 225, label: "灯台書房" },
  square: { x: 777, y: 660, width: 95, height: 133, label: "時計広場" },
  pier: { x: 603, y: 892, width: 104, height: 103, label: "帆船桟橋" },
} as const;
export const formats = ["小冊子", "謎解き", "絵札"] as const;
export const tones = ["穏やか", "気さく", "端的"] as const;
const short = z.string().trim().min(1).max(42);
const body = z.string().trim().min(1).max(1600);
const portraitSchema = z
  .string()
  .max(650000)
  .regex(/^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/)
  .optional();
const companySchema = z.object({
  id: z.string(),
  name: short,
  agent: short,
  face: z.enum(castIds),
  tone: z.enum(tones),
  portrait: portraitSchema,
  greeting: z.string().trim().max(150).optional(),
  preference: z.string().max(180),
});
const edition = z.object({ title: short, body, answer: z.string().max(80) });
const workSchema = edition.extend({
  id: z.string(),
  company: z.string(),
  brief: body,
  format: z.enum(formats),
  printed: z.boolean(),
  notes: z.string().max(1600),
  editions: z.array(edition),
});
const entry = z.object({ id: z.string(), label: z.string(), amount: z.number().int() });
export const townSchema = z.object({
  version: z.literal(1),
  companies: z.array(companySchema).min(1),
  works: z.array(workSchema),
  ledger: z.array(entry),
  press: z.boolean(),
  archive: z.boolean(),
  telescope: z.boolean().default(false),
  welcome: z.boolean().optional(),
});
export type Town = z.infer<typeof townSchema>;
export type Company = z.infer<typeof companySchema>;
export type Work = z.infer<typeof workSchema>;
export const balance = (game: Town) => game.ledger.reduce((sum, e) => sum + e.amount, 0);
export const issued = (game: Town) => game.works.filter((w) => w.printed).length;
export const newTown = (): Town => ({
  version: 1,
  companies: [{ id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" }],
  works: [],
  ledger: [{ id: "welcome", label: "開業支度金", amount: 100 }],
  press: false,
  archive: false,
  telescope: false,
});
export type Move =
  | { kind: "idea"; id: string; company: string; brief: string; format: Work["format"] }
  | { kind: "edit"; id: string; title: string; body: string; answer: string }
  | { kind: "shelve"; id: string }
  | { kind: "build"; id: string; name: string }
  | { kind: "greeted" }
  | { kind: "tool"; id: "press" | "archive" | "telescope" }
  | {
      kind: "custom";
      id: string;
      agent: string;
      face: CastId;
      tone: Company["tone"];
      preference: string;
      portrait?: string;
      greeting?: string;
    }
  | { kind: "note"; id: string; text: string };

function fail(reason: string): never {
  throw new Error(reason);
}
export function applyMove(previous: Town, action: Move): Town {
  const next = structuredClone(previous);
  function book(id: string) {
    return next.works.find((w) => w.id === id) ?? fail("作品を見つけられませんでした。");
  }
  function company(id: string) {
    return next.companies.find((c) => c.id === id) ?? fail("会社を見つけられませんでした。");
  }
  function pay(id: string, label: string, amount: number) {
    if (balance(next) + amount < 0) fail("コインが足りません。書店に新作を置くと刊行祝いが入ります。");
    next.ledger.push({ id, label, amount });
  }
  switch (action.kind) {
    case "greeted":
      if (!next.welcome) return previous;
      next.welcome = false;
      break;
    case "idea": {
      company(action.company);
      if (next.works.some((w) => w.id === action.id)) return previous;
      const brief = body.safeParse(action.brief);
      if (!brief.success) fail("作りたいものを1〜1600文字で書いてください。");
      next.works.push({
        id: action.id,
        company: action.company,
        brief: brief.data,
        title: brief.data.slice(0, 32),
        body: brief.data,
        format: action.format,
        answer: "",
        printed: false,
        notes: "",
        editions: [],
      });
      break;
    }
    case "tool": {
      if (next[action.id]) return previous;
      if (action.id === "press" && !next.works.length) fail("先に社員と企画を一つ残しましょう。");
      if (action.id === "archive" && (!issued(next) || next.companies.length < 2))
        fail("刊行した作品と二社目が必要です。");
      if (action.id === "telescope" && !issued(next)) fail("最初の一冊を刊行すると望遠鏡を設置できます。");
      const cost = { press: 20, archive: 40, telescope: 30 };
      const label = { press: "制作道具", archive: "継続案件の資料棚", telescope: "調査用の望遠鏡" };
      pay(action.id, label[action.id], -cost[action.id]);
      next[action.id] = true;
      break;
    }
    case "edit": {
      if (!next.press) fail("先に制作道具を用意してください。");
      const work = book(action.id);
      const result = edition.safeParse(action);
      if (!result.success) fail("題名と本文を入力してください。");
      if (work.format === "謎解き" && !result.data.answer.trim()) fail("謎解きには答えを一つ入れてください。");
      if (work.printed && !next.archive) fail("刊行した作品を改訂するには資料棚が必要です。");
      if (work.title === result.data.title && work.body === result.data.body && work.answer === result.data.answer)
        return previous;
      if (next.archive) work.editions.push({ title: work.title, body: work.body, answer: work.answer });
      Object.assign(work, result.data);
      break;
    }
    case "shelve": {
      const work = book(action.id);
      if (work.printed) return previous;
      if (!next.press) fail("先に制作道具を用意してください。");
      if (work.format === "謎解き" && !work.answer.trim()) fail("編集机で問題と答えを用意してください。");
      work.printed = true;
      pay("issue-" + work.id, "刊行祝い「" + work.title + "」", 120);
      break;
    }
    case "build": {
      if (next.companies.some((c) => c.id === action.id)) return previous;
      const plot = plots.find((p) => p.id === action.id) ?? fail("空地を見つけられませんでした。");
      if (issued(next) < plot.books) fail("書店に " + plot.books + " 作を届けると、この空地を使えます。");
      const name = short.safeParse(action.name);
      if (!name.success) fail("会社の名前を入力してください。");
      pay("build-" + plot.id, name.data + "の設立", -plot.cost);
      const occupied = new Set(next.companies.map((c) => c.face));
      const face = occupied.has(plot.face) ? (castIds.find((id) => !occupied.has(id)) ?? plot.face) : plot.face;
      const person = cast[face];
      next.companies.push({
        id: plot.id,
        name: name.data,
        agent: person.name,
        face,
        tone: person.tone,
        preference: "",
      });
      break;
    }
    case "custom": {
      const c = company(action.id);
      const result = companySchema.safeParse({
        ...c,
        agent: action.agent,
        face: action.face,
        tone: action.tone,
        preference: action.preference.trim(),
        portrait: action.portrait,
        greeting: action.greeting,
      });
      if (!result.success) fail("名前や設定の長さを確認してください。");
      Object.assign(c, result.data);
      break;
    }
    case "note": {
      if (!next.archive) fail("先に資料棚を用意してください。");
      if (action.text.length > 1600) fail("資料は1600文字までです。");
      book(action.id).notes = action.text.trim();
      break;
    }
  }
  return next;
}
