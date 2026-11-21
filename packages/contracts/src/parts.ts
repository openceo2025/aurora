// 人物の部品。つくり手は、見た目 × 性格の型 × 声 × 関係 × 名前 × 得意分野の組み合わせで決まる（docs/07-architecture.md の12）。
// 決まった組み合わせに名前を付けたものが、公式の人物（Persona）。利用者が自分の見た目と口調を持ち込むこともできる（custom）。
import { z } from "zod";
import { Field, FrontId, Gender, HexColor, LookStyle, PersonaRole, Primitive } from "./common.ts";
import { AgencyId, CustomLookId, LookId, PersonaId, PersonalityId, RelationId, SpriteId, VoiceId } from "./ids.ts";

const NameCandidate = z.object({
  name: z.string().min(1),
  reading: z.string().min(1),
});

// ── 見た目 ─────────────────────────────────────

/** 見た目の設計。基準の絵を描く人が、そのまま読む。 */
export const LookDesign = z.object({
  /** 見た目の年齢。全員、大人（18以上）。 */
  age: z.number().int().min(18),
  /** 顔立ち。輪郭、眉、目元の形、鼻、口、肌の色合い、目立つ特徴（T-032 が全員に書く。それまでは省ける）。 */
  face: z.string().min(1).optional(),
  hair: z.string().min(1),
  eyes: z.string().min(1),
  build: z.string().min(1),
  /** 通常の服。150枚を通して着る1着。 */
  outfit: z.string().min(1),
  /** 持ち物。なくても成り立つ小さな物1つまで。 */
  props: z.string().optional(),
  stance: z.string().min(1),
  /** 表情の癖。 */
  habit: z.string().min(1),
});
export type LookDesign = z.infer<typeof LookDesign>;

/** この見た目を選んだときの、おすすめの組み合わせ。出会いの画面で、最初に見せる。 */
export const LookRecommendation = z.object({
  /** 役ごとの、おすすめの性格の型。 */
  personalities: z.object({ oshi: PersonalityId, secretary: PersonalityId, staff: PersonalityId }),
  voice: VoiceId.optional(),
  field: Field.optional(),
  /** 名前の候補。3つ。 */
  names: z.array(NameCandidate).length(3),
});
export type LookRecommendation = z.infer<typeof LookRecommendation>;

/**
 * 服ちがい（formal・sport・off）を着たときの見た目。体つき・顔立ち・髪・目は通常と同じで、服と身につける物だけが変わる。
 * 作画の道具は、服ちがいの絵の指示文に、通常の prompt のかわりに、この prompt を使う（docs/setup/comfyui.md の16）。
 */
export const OutfitLook = z.object({
  /** その服の説明（日本語）。 */
  design: z.string().min(1),
  /** その服を着た、完全な見た目の指示文（英語）。通常の prompt の最初の4文（体つき・顔立ち・髪・目）を、そのまま写して始める。 */
  prompt: z.string().min(1),
});
export type OutfitLook = z.infer<typeof OutfitLook>;

/** content/looks/<番号>.json。立ち絵は、1つの見た目につき150枚（docs/10-art-brief.md の1）。 */
export const Look = z
  .object({
    id: LookId,
    gender: Gender,
    style: LookStyle,
    /** 絵柄の中の味（clean、soft、natural など）。 */
    flavor: z.string().regex(/^[a-z][a-z0-9_]*$/),
    /** 主の色。 */
    themeColor: HexColor,
    /** 絵の置き場。assets/ からの相対パス。省くと looks/<番号>。 */
    artDir: z.string().optional(),
    /** 持っている絵の番号。絵が出来るまでは空。 */
    sprites: z.array(SpriteId).default([]),
    design: LookDesign,
    /**
     * 描くときの指示文（英語）。人物の見た目だけを書く。絵柄の言葉は、味ごとの共通文が持つ。
     * 文の並び：体つき、顔立ち、髪、目、服、身につける物（docs/07-architecture.md の12）。
     */
    prompt: z.string().min(1),
    /** 服ちがい3着の見た目（T-032 が全員に書く。それまでは省ける）。 */
    outfits: z.object({ formal: OutfitLook, sport: OutfitLook, off: OutfitLook }).optional(),
    recommend: LookRecommendation,
  })
  .superRefine((look, ctx) => {
    const seen = new Set<string>();
    look.sprites.forEach((id, index) => {
      if (seen.has(id))
        ctx.addIssue({ code: "custom", path: ["sprites", index], message: `絵の番号が重なっています：${id}` });
      seen.add(id);
    });
  });
export type Look = z.infer<typeof Look>;

// ── 性格の型 ───────────────────────────────────

/**
 * 性格の型。口調、芯、弱み。AIモデルへの指示に入る（content/prompts/director/system.md の3）。
 * 文の中の {i} は、見た目の性別に合わせた一人称（firstPerson）に、{call} は、利用者の呼び方に、{self} は、つくり手自身の名前に置き換わる（behaviour.ts の SCRIPT_TOKENS）。
 */
export const Personality = z.object({
  id: PersonalityId,
  role: PersonaRole,
  /** 型の名前。画面の「性格」の選択肢に出る。 */
  name: z.string().min(1),
  /** 口調の説明。 */
  speech: z.string().min(1),
  /** 性格の芯。 */
  core: z.string().min(1),
  /** 弱み。応援や購入を求める理由にしない。 */
  weakness: z.string().min(1),
  /** 夢（推し）。 */
  dream: z.string().optional(),
  likes: z.array(z.string()),
  dislikes: z.array(z.string()),
  /** 一人称。見た目の性別に合わせて選ぶ。 */
  firstPerson: z.object({ male: z.string().min(1), female: z.string().min(1) }),
  /** 呼び方の提案。3つ以上。{name} が、利用者の名前に置き換わる。 */
  callNames: z.array(z.string().min(1)).min(3),
  /** やらないこと。 */
  never: z.array(z.string().min(1)).min(1),
  /** 話し方の例。{i}、{call}、{self} を含んでよい。自分の名前は {self} と書き、公式の人物の名前は書かない。 */
  samples: z.array(z.string().min(1)).min(5),
});
export type Personality = z.infer<typeof Personality>;

// ── 声・関係 ───────────────────────────────────

export const Voice = z.object({
  id: VoiceId,
  /** 声の提供元。 */
  provider: z.string().min(1),
  /** 提供元での、声の番号。 */
  providerVoice: z.string().min(1),
  gender: Gender,
  description: z.string().min(1),
});
export type Voice = z.infer<typeof Voice>;

/** 利用者との関係。マネージャー、相棒、最初のファン、など。 */
export const Relation = z.object({
  id: RelationId,
  name: z.string().min(1),
  /** AIモデルへの指示。つくり手が、利用者をどう位置づけて話すか。 */
  directive: z.string().min(1),
});
export type Relation = z.infer<typeof Relation>;

// ── 公式の人物（決まった組み合わせに、名前を付けたもの） ───────────

export const Persona = z.object({
  id: PersonaId,
  role: PersonaRole,
  /** 出る入口。 */
  fronts: z.array(FrontId).min(1),
  name: z.string().min(1),
  reading: z.string().min(1),
  /** 一人称を決めるための性別。見た目が決まっていれば、見た目と同じにする。 */
  gender: Gender,
  /** 全員18歳以上。 */
  age: z.number().int().min(18).optional(),
  personality: PersonalityId,
  /** 得意分野。公式の推し（街に住む、公式のつくり手）が持つ。最初の5分の台本（script.md）は、この得意分野の台詞で書く。 */
  field: Field.optional(),
  /** 見た目。決まるまでは省く。 */
  look: LookId.optional(),
  voice: VoiceId.optional(),
  relation: RelationId.optional(),
  /** 得意な力。 */
  primitives: z.array(Primitive),
  /** 最初に選んだとき、はじめから使える力。 */
  startingPrimitives: z.array(Primitive).default([]),
  themeColor: HexColor.optional(),
  /** 既定の派遣元。 */
  agency: AgencyId.optional(),
});
export type Persona = z.infer<typeof Persona>;

// ── 利用者の選択（命令と写しで使う） ───────────────────────

/** 見た目の選び方。catalogue は content の100人から、custom は自分で持ち込んだもの。 */
export const LookChoice = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("catalogue"), id: LookId }),
  z.object({ kind: z.literal("custom"), id: CustomLookId }),
]);
export type LookChoice = z.infer<typeof LookChoice>;

/** 写しの中の見た目。持ち込みの見た目は、絵の一覧（manifest）の場所を持つ。本人にだけ見える。 */
export const LookRef = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("catalogue"), id: LookId }),
  z.object({ kind: z.literal("custom"), id: CustomLookId, manifestUrl: z.string().min(1) }),
]);
export type LookRef = z.infer<typeof LookRef>;

/** 性格の選び方。持ち込みは、自分で書いた口調（検査してから使う）。 */
export const PersonalityChoice = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("catalogue"), id: PersonalityId }),
  z.object({ kind: z.literal("custom"), tone: z.string().trim().min(1).max(600) }),
]);
export type PersonalityChoice = z.infer<typeof PersonalityChoice>;

export const LaunchLookId = z.enum(["h14", "g12"]);

/** つくり手を1人作る（拠点を作る、雇う）ときの、部品の選び方。 */
export const AgentBuild = z.object({
  look: LookChoice,
  personality: PersonalityChoice,
  voiceId: VoiceId,
  /** 利用者との関係。推しだけ。 */
  relationId: RelationId.optional(),
  /** 利用者が付ける名前。 */
  name: z.string().trim().min(1).max(20),
  /** 得意分野。推しだけ。最初に使える力が決まる。 */
  field: Field.optional(),
});
export type AgentBuild = z.infer<typeof AgentBuild>;
