// content/ に置くデータの形。人物、派遣元、スタジオ、品目、街、住民、品物、場面、数字。
// データは人とモデルが書く。読み込むときに、必ずここの型で検査する。
import { z } from "zod";
import { Coins, Expression, FrontId, MicroUsd, MilliEnergy, Primitive, ViewerKind, Yen } from "./common.ts";
import {
  AgencyId,
  BeatId,
  ItemId,
  MilestoneId,
  PersonaId,
  PlaceId,
  PlanId,
  RecipeId,
  ResidentId,
  SkuId,
  StepId,
  StudioId,
  VenueId,
} from "./ids.ts";

// ── 人物 ───────────────────────────────────────

export const PersonaRole = z.enum(["oshi", "secretary", "staff", "companion"]);
export type PersonaRole = z.infer<typeof PersonaRole>;

export const PersonaArt = z.object({
  /** 立ち絵（基準の絵）。assets/ からの相対パス。 */
  base: z.string(),
  /** 表情ごとの絵。ない表情は base を使う。 */
  expressions: z.partialRecord(Expression, z.string()),
  /** 目を閉じた絵。まばたきに使う。 */
  blink: z.string().optional(),
  /** 部屋の背景（推しだけ）。 */
  room: z.string().optional(),
  /** 箱庭で歩く絵の組（率いる）。 */
  sprite: z.string().optional(),
});
export type PersonaArt = z.infer<typeof PersonaArt>;

export const Persona = z.object({
  id: PersonaId,
  role: PersonaRole,
  fronts: z.array(FrontId).min(1),
  name: z.string().min(1),
  reading: z.string().min(1),
  /** 登場人物は全員18歳以上。 */
  age: z.number().int().min(18),
  gender: z.enum(["female", "male", "other"]),
  /** 一人称。 */
  firstPerson: z.string().min(1),
  /** 口調の説明。AIモデルへの指示にそのまま入る。 */
  speech: z.string().min(1),
  /** 性格の芯。 */
  core: z.string().min(1),
  /** 作りたいもの、かなえたいこと（推し）。 */
  dream: z.string().optional(),
  /** 弱み。課金の理由に使わない。 */
  weakness: z.string().optional(),
  likes: z.array(z.string()),
  dislikes: z.array(z.string()),
  /** 得意な力。 */
  primitives: z.array(Primitive),
  /** この人物を最初に選んだとき、はじめから使える力。 */
  startingPrimitives: z.array(Primitive).default([]),
  /** 呼び方の提案。3つ以上。{name} が利用者の名前に置き換わる。 */
  callNames: z.array(z.string()).min(3),
  /** 主の色。#rrggbb。 */
  themeColor: z.string().regex(/^#[0-9a-f]{6}$/),
  art: PersonaArt,
  voice: z.object({ provider: z.string(), ref: z.string() }).optional(),
  /** 既定の派遣元。 */
  agency: AgencyId.optional(),
});
export type Persona = z.infer<typeof Persona>;

// ── 派遣元（AIモデルの提供元） ─────────────────────────

export const Agency = z.object({
  id: AgencyId,
  /** house は標準の頭脳。画面に提供元の名前を出さない。 */
  tier: z.enum(["house", "premium"]),
  /** 街での名前。 */
  name: z.string().min(1),
  /** 提供元とモデルの実名。premium だけが持ち、画面に出す。 */
  vendor: z.string().optional(),
  /** 得意なこと。画面に出す短い文。 */
  strengths: z.array(z.string()),
  route: z.object({
    adapter: z.enum(["house", "openrouter", "byok"]),
    model: z.string().min(1),
  }),
  /** 会話1回のエネルギー。house は 0。 */
  talkMilliEnergy: MilliEnergy.nonnegative(),
  /** 作品づくりの値段に掛ける倍率。1000 で等倍。 */
  workPermille: z.number().int().positive(),
});
export type Agency = z.infer<typeof Agency>;

// ── スタジオ（力） ──────────────────────────────────

export const Studio = z.object({
  id: StudioId,
  primitive: Primitive,
  name: z.string().min(1),
  blurb: z.string(),
  priceCoins: Coins.nonnegative(),
  /** 買収したとき付いてくる社員（率いる）。 */
  staff: z.array(PersonaId).default([]),
});
export type Studio = z.infer<typeof Studio>;

// ── 品目 ───────────────────────────────────────

export const StepKind = z.enum(["plan", "write", "code", "image", "music", "voice", "compose", "assemble", "moderate"]);
export type StepKind = z.infer<typeof StepKind>;

export const RecipeStep = z.object({
  id: StepId,
  kind: StepKind,
  /** この段が使う力。組み立てと検査にはない。 */
  primitive: Primitive.optional(),
  /** 画面の「いまやっていること」に出る一言。例：「ネームを切っている」 */
  label: z.string().min(1),
  /** AIモデルへの指示のファイル。content/ からの相対パス。 */
  prompt: z.string().optional(),
  /** 先に終わっている必要がある段。空なら、前の段のあと。 */
  after: z.array(StepId).default([]),
  /** 構想が返した配列の名前。その数だけ、この段を並べて動かす。例："pages" */
  fanOut: z.string().optional(),
});
export type RecipeStep = z.infer<typeof RecipeStep>;

export const Recipe = z.object({
  id: RecipeId,
  name: z.string().min(1),
  blurb: z.string(),
  cluster: z.enum(["play", "story", "sound", "picture", "video", "work", "share"]),
  /** 作るのに必要な力。全部そろうと開く。 */
  requires: z.array(Primitive).min(1),
  viewer: ViewerKind,
  venue: VenueId,
  weight: z.enum(["small", "medium", "large"]),
  /** 目安の秒数。最初の5分に使えるのは、small で 90 秒以内のもの。 */
  estimatedSeconds: z.number().int().positive(),
  steps: z.array(RecipeStep).min(1),
  /** 分かれ道の質問。1作品に1回まで。どの段のあとに尋ねるか。 */
  question: z.object({ after: StepId, prompt: z.string() }).optional(),
  fronts: z.array(FrontId).min(1),
  /** 最初の5分で作ってよいか。 */
  firstSession: z.boolean().default(false),
});
export type Recipe = z.infer<typeof Recipe>;

// ── 街 ────────────────────────────────────────

export const Place = z.object({
  id: PlaceId,
  kind: z.enum(["home", "venue", "studios", "agencies", "shop", "plaza", "lot"]),
  name: z.string().min(1),
  blurb: z.string(),
  /** 地図の上の位置。左上が (0,0)、右下が (1,1)。 */
  map: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }),
  /** kind が venue のとき、会場の番号。 */
  venue: VenueId.optional(),
});
export type Place = z.infer<typeof Place>;

/** AI住民。売れ行きの計算に使う。docs/04-town-and-market.md の3。 */
export const Resident = z.object({
  id: ResidentId,
  name: z.string().min(1),
  age: z.number().int().min(18),
  /** 感想の口調を決める一行。 */
  voice: z.string().min(1),
  /** 好みの札と、その強さ（0〜1）。 */
  tastes: z.record(z.string(), z.number().min(0).max(1)),
  venues: z.array(VenueId).min(1),
  /** よく動く時刻（日本時間、0〜23）。 */
  activeHours: z.array(z.number().int().min(0).max(23)).min(1),
  wallet: z.enum(["low", "mid", "high"]),
});
export type Resident = z.infer<typeof Resident>;

// ── 品物と資源 ───────────────────────────────────

export const Item = z.object({
  id: ItemId,
  kind: z.enum(["furniture", "outfit", "prop", "resource", "skill"]),
  fronts: z.array(FrontId).min(1),
  name: z.string().min(1),
  blurb: z.string(),
  /** コインで買うときの値段。 */
  priceCoins: Coins.nonnegative().optional(),
  /** 円で直接買うときの商品。 */
  sku: SkuId.optional(),
  /** kind が skill のとき、覚える力。 */
  primitive: Primitive.optional(),
  art: z.string().optional(),
});
export type Item = z.infer<typeof Item>;

// ── 場面（つくり手のふるまい） ───────────────────────────

export const BeatTrigger = z.enum([
  "first_meeting",
  "visit",
  "morning",
  "project_started",
  "step_started",
  "question",
  "work_completed",
  "release",
  "reaction",
  "review",
  "milestone",
  "slump",
  "idle_talk",
  "late_night",
  "thanks",
  "failure",
]);
export type BeatTrigger = z.infer<typeof BeatTrigger>;

export const ScriptedLine = z.object({
  text: z.string().min(1),
  expression: Expression,
  /** 事前に録った音声。assets/ からの相対パス。 */
  voice: z.string().optional(),
});
export type ScriptedLine = z.infer<typeof ScriptedLine>;

/**
 * 場面。入口ごとの作り分けは、ここで行う。
 * 購入の入口を持つ項目は、わざと作っていない（docs/01-product.md 決まり4）。
 */
export const Beat = z.object({
  id: BeatId,
  front: FrontId,
  trigger: BeatTrigger,
  roles: z.array(PersonaRole).min(1),
  /** 同じきっかけに複数当てはまるとき、大きいほうを選ぶ。 */
  priority: z.number().int(),
  /** 同じ場面を次に出せるまでの時間。 */
  cooldownHours: z.number().int().nonnegative(),
  maxPerDay: z.number().int().positive(),
  /** AIモデルへの指示。人物と記憶は別に付く。 */
  directive: z.string().min(1),
  /** 台本つきの台詞。あれば、AIモデルを呼ばずにこれを出す。 */
  scripted: z.array(ScriptedLine).default([]),
});
export type Beat = z.infer<typeof Beat>;

export const Milestone = z.object({
  id: MilestoneId,
  front: FrontId,
  name: z.string().min(1),
  coins: Coins.nonnegative(),
  /** 一枚絵が残る節目か。 */
  still: z.boolean().default(false),
});
export type Milestone = z.infer<typeof Milestone>;

// ── 数字（content/economy.json） ─────────────────────────

export const Plan = z.object({
  id: PlanId,
  name: z.string().min(1),
  priceYen: Yen,
  monthlyMilliEnergy: MilliEnergy.nonnegative(),
  talksPerDay: z.number().int().positive(),
  voicedLinesPerDay: z.number().int().nonnegative(),
  leadSlots: z.number().int().positive(),
  premiumAgencies: z.boolean(),
  deepMemory: z.boolean(),
  removeBadge: z.boolean(),
  /** 利用者1人・1日の原価の上限。 */
  dailyCostCap: MicroUsd,
});
export type Plan = z.infer<typeof Plan>;

export const Economy = z.object({
  /** 1米ドルあたりの円（×1000）。 */
  milliYenPerUsd: z.number().int().positive(),
  /** 原価に掛ける倍率。2500 で2.5倍。 */
  markupPermille: z.number().int().positive(),
  free: z.object({
    giftMilliEnergy: MilliEnergy.nonnegative(),
    dailyMilliEnergy: MilliEnergy.nonnegative(),
    capMilliEnergy: MilliEnergy.nonnegative(),
  }),
  plans: z.array(Plan).min(1),
  topups: z.array(
    z.object({
      sku: SkuId,
      priceYen: Yen,
      milliEnergy: MilliEnergy.positive(),
      expiresInDays: z.number().int().max(180),
    }),
  ),
  /** 品目ごとの値段。 */
  recipePrices: z.record(
    z.string(),
    z.object({ standard: MilliEnergy.nonnegative(), high: MilliEnergy.nonnegative().optional() }),
  ),
  voicedLineMilliEnergy: MilliEnergy.nonnegative(),
  stillMilliEnergy: MilliEnergy.nonnegative(),
  caps: z.object({
    globalDailyCost: MicroUsd,
    monthlySpendYen: Yen,
  }),
  coins: z.object({
    dailyVisit: Coins.nonnegative(),
    /** 広場で買われたとき、作り手に入る割合（‰）。 */
    plazaSharePermille: z.number().int().min(0).max(1000),
    /** 品目の重さごとの、街での売上の下限と上限。 */
    marketRange: z.record(z.enum(["small", "medium", "large"]), z.object({ min: Coins, max: Coins })),
  }),
});
export type Economy = z.infer<typeof Economy>;
