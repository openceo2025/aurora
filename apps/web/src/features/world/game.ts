import {
  harbourCast,
  harbourFurniture,
  harbourPlots,
  harbourReleaseCoins,
  harbourWelcomeCoins,
  type HarbourFace,
  type HarbourTone,
} from "@aurora/contracts";
import { z } from "zod";

// 決まりの数（空地・家具の値段と条件、お祝い、支度金）と5人の相棒は、サーバーの港と同じもの
// （packages/contracts の harbour.ts）を使う。地図の位置と言葉は、画面のもの。

export const castIds = ["mio", "kai", "ritsu", "nagi", "ren"] as const satisfies readonly HarbourFace[];
export type CastId = (typeof castIds)[number];
/** 相棒になれる5人（名前・役・口調）。 */
export const cast = harbourCast;
export const openingWords: Record<CastId, string> = {
  mio: "見てください。窓からの光で、色がよく分かります。ここで最初の仕事を考えませんか。",
  kai: "床がきしむな。いい音だ。今は何もないけど、いつかこの部屋から街じゅうに届くものを作ろう。",
  ritsu: "声が響くね。道具を入れたら、どんな音になるだろう。まずは一つ、ここで作るものを決めようか。",
  nagi: "壁も床も、まだまっさら。窓から見える海の青、忘れないうちに描きたい。最初は何を作る？",
  ren: "この窓、港をひと目で見渡せますね。机を置く場所はあとで測るとして、まず二人の最初の仕事を決めましょう。",
};
const plotLayout = [
  {
    id: "west",
    name: "運河西の空地",
    district: "運河西通り",
    x: 269,
    y: 474,
    width: 170,
    worker: { x: 402, y: 533 },
    idea: "西運河企画室",
  },
  {
    id: "quay",
    name: "波止場の空地",
    district: "東波止場",
    x: 1204,
    y: 677,
    width: 182,
    worker: { x: 1342, y: 720 },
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
    idea: "風見工房",
  },
] as const;
/** 空地。値段（cost）、使えるようになる街に出した作品の数（released）、最初の社員の顔（face）はサーバーと同じ。 */
export const plots = plotLayout.map((plot) => ({ ...plot, ...harbourPlots[plot.id] }));
export const spots = {
  studio: { x: 961, y: 528, width: 240, height: 210, label: "汐風制作室" },
  gallery: { x: 573, y: 556, width: 236, height: 225, label: "灯台ギャラリー" },
  square: { x: 777, y: 660, width: 95, height: 133, label: "時計広場" },
  pier: { x: 603, y: 892, width: 104, height: 103, label: "帆船桟橋" },
} as const;
/** 作品の種類。いまは文章だけ。絵描き台やパソコンを置くと増える（docs/harbour-service-plan.md）。 */
export const workKinds = ["text"] as const;
export const kindNames: Record<(typeof workKinds)[number], string> = { text: "文章" };
export const tones = ["穏やか", "気さく", "端的"] as const satisfies readonly HarbourTone[];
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
const version = z.object({ title: short, body });
const workSchema = version.extend({
  id: z.string(),
  company: z.string(),
  brief: body,
  kind: z.enum(workKinds),
  /** 街に出したか。 */
  released: z.boolean(),
  notes: z.string().max(1600),
  /** 前の版。資料棚があるときだけ残す。 */
  versions: z.array(version),
});
const entry = z.object({ id: z.string(), label: z.string(), amount: z.number().int() });
const townFields = {
  companies: z.array(companySchema).min(1),
  ledger: z.array(entry),
  archive: z.boolean(),
  telescope: z.boolean().default(false),
  welcome: z.boolean().optional(),
};
const currentTown = z.object({ version: z.literal(2), ...townFields, works: z.array(workSchema) });

// 2026-12-07 までの記録（version 1）。作品を本に見立て、形式・謎解きの答え・刊行・編集机の購入を持っていた。
const legacyEdition = z.object({ title: short, body, answer: z.string().max(80) });
const legacyWork = legacyEdition.extend({
  id: z.string(),
  company: z.string(),
  brief: body,
  format: z.enum(["小冊子", "謎解き", "絵札"]),
  printed: z.boolean(),
  notes: z.string().max(1600),
  editions: z.array(legacyEdition),
});
const legacyTown = z.object({
  version: z.literal(1),
  ...townFields,
  works: z.array(legacyWork),
  press: z.boolean(),
});

/** 謎解きの答えは、本文の末尾に残す。本文の上限（1600字）を超えないよう、本文の終わりを詰める。 */
function withAnswer(text: string, answer: string) {
  const tail = answer.trim() ? "\n\n答え：" + answer.trim() : "";
  const head = Array.from(text);
  while (head.length && head.join("").length + tail.length > 1600) head.pop();
  return head.join("") + tail;
}

function upgrade(old: z.infer<typeof legacyTown>): z.infer<typeof currentTown> {
  const { press: _press, works, ...rest } = old;
  return {
    ...rest,
    version: 2,
    works: works.map(({ format: _format, printed, answer, editions, ...work }) => ({
      ...work,
      kind: "text",
      body: withAnswer(work.body, answer),
      released: printed,
      versions: editions.map((e) => ({ title: e.title, body: withAnswer(e.body, e.answer) })),
    })),
  };
}

/** 街の記録。古い記録（version 1）は、読むときに新しい形に読み替える。 */
export const townSchema = z.union([currentTown, legacyTown.transform(upgrade)]);
export type Town = z.infer<typeof currentTown>;
export type Company = z.infer<typeof companySchema>;
export type Work = z.infer<typeof workSchema>;
export const balance = (game: Town) => game.ledger.reduce((sum, e) => sum + e.amount, 0);
/** 街に出した作品の数。 */
export const releasedCount = (game: Town) => game.works.filter((w) => w.released).length;
/**
 * 作品と頼みの番号（UUID v4）。サーバーの港の番号は UUID。
 * crypto.randomUUID は安全な接続でしか使えないので、同じネットワークでの試用でも動く getRandomValues から作る。
 */
export function newWorkId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
export const newTown = (): Town => ({
  version: 2,
  companies: [{ id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" }],
  works: [],
  ledger: [{ id: "welcome", label: "開業支度金", amount: harbourWelcomeCoins }],
  archive: false,
  telescope: false,
});
export type Move =
  | { kind: "idea"; id: string; company: string; brief: string }
  | { kind: "edit"; id: string; title: string; body: string }
  | { kind: "release"; id: string }
  | { kind: "build"; id: string; name: string }
  | { kind: "greeted" }
  | { kind: "tool"; id: "archive" | "telescope" }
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
  function work(id: string) {
    return next.works.find((w) => w.id === id) ?? fail("作品を見つけられませんでした。");
  }
  function company(id: string) {
    return next.companies.find((c) => c.id === id) ?? fail("会社を見つけられませんでした。");
  }
  function pay(id: string, label: string, amount: number) {
    if (balance(next) + amount < 0) fail("コインが足りません。作品を街に出すと、お祝いのコインが届きます。");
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
        kind: "text",
        released: false,
        notes: "",
        versions: [],
      });
      break;
    }
    case "tool": {
      if (next[action.id]) return previous;
      const rule = harbourFurniture[action.id];
      if (releasedCount(next) < rule.released || next.companies.length < rule.companies)
        fail(
          action.id === "archive" ? "街に出した作品と二社目が必要です。" : "最初の作品を街に出すと望遠鏡を置けます。",
        );
      pay(action.id, rule.label, -rule.cost);
      next[action.id] = true;
      break;
    }
    case "edit": {
      const item = work(action.id);
      const result = version.safeParse(action);
      if (!result.success) fail("題名と本文を入力してください。");
      if (item.released && !next.archive) fail("街に出した作品を直すには資料棚が必要です。");
      if (item.title === result.data.title && item.body === result.data.body) return previous;
      if (next.archive) item.versions.push({ title: item.title, body: item.body });
      Object.assign(item, result.data);
      break;
    }
    case "release": {
      const item = work(action.id);
      if (item.released) return previous;
      item.released = true;
      pay("release-" + item.id, "「" + item.title + "」を街に出したお祝い", harbourReleaseCoins);
      break;
    }
    case "build": {
      if (next.companies.some((c) => c.id === action.id)) return previous;
      const plot = plots.find((p) => p.id === action.id) ?? fail("空地を見つけられませんでした。");
      if (releasedCount(next) < plot.released) fail("作品を " + plot.released + " つ街に出すと、この空地を使えます。");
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
      work(action.id).notes = action.text.trim();
      break;
    }
  }
  return next;
}
