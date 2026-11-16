// つくり手のふるまいの、データの形。仕様は docs/director.md、データは content/ にある。
//   場面（content/fronts/<入口>/beats）、台本つきの台詞、最初の5分の台詞（first-session/lines.json）、
//   絆（bond.json）、親密の絵が出る状況（situations.json）、服（outfits.json）、出してはいけない言い方（banned.json）
import { z } from "zod";
import { FrontId, Intensity, Outfit, PersonaRole } from "./common.ts";
import { BeatId, Emotion, Gesture, PersonalityId, SpriteId, UserActId } from "./ids.ts";

// ── 状況の条件（when） ─────────────────────────────

/** 「この訪問で起きた出来事」の種類（docs/director.md の10）。 */
export const SituationEvent = z.enum([
  "work_completed",
  "work_viewed",
  "work_shared",
  "question_asked",
  "chose_against_recommendation",
  "release_asked",
  "sale_while_present",
  "review_while_present",
  "first_human_reaction",
  "hit",
  "flop",
  "ranked_first",
  "step_failed_while_present",
  "project_failed",
  "primitive_unlocked",
  "wip_tapped",
  "festival_started",
  "anniversary",
  "bond_reached_10",
]);
export type SituationEvent = z.infer<typeof SituationEvent>;

/** 迎える場面（greeting）と、発表の場面（release）。 */
export const SceneKind = z.enum(["greeting", "release"]);
export type SceneKind = z.infer<typeof SceneKind>;

const count = z.number().int().nonnegative();
const hour = z.number().int().min(0).max(23);

/**
 * 状況の条件。書いてあるものが、全部成り立つときだけ成り立つ。
 * 使える言葉は、docs/director.md の10にあるものだけ（知らない言葉は、検査で落ちる）。
 */
export const When = z
  .strictObject({
    userAct: z.union([UserActId, z.array(UserActId).min(1)]).optional(),
    chatStreak: count.optional(),
    teaseCountInVisit: count.optional(),
    idleSeconds: count.optional(),
    visitGapDays: count.optional(),
    daysSinceMetAtLeast: count.optional(),
    worksTogetherAtLeast: count.optional(),
    /** 日本時間の時刻の範囲。hourTo は含まない。hourFrom のほうが大きいときは、日をまたぐ。 */
    hourFrom: hour.optional(),
    hourTo: hour.optional(),
    weekend: z.boolean().optional(),
    everyNthDay: z.number().int().min(2).optional(),
    scene: SceneKind.optional(),
    agentWorking: z.boolean().optional(),
    hasNews: z.boolean().optional(),
    answeredOwnInProject: z.boolean().optional(),
    reviewAvgAtLeast: z.number().int().min(0).max(100).optional(),
    latestWorkIsHit: z.boolean().optional(),
    flopStreak: count.optional(),
    plazaCheerOtherWithinHours: count.optional(),
    recipeWeight: z.enum(["small", "medium", "large"]).optional(),
    event: SituationEvent.optional(),
  })
  .superRefine((when, ctx) => {
    if ((when.hourFrom === undefined) !== (when.hourTo === undefined)) {
      ctx.addIssue({ code: "custom", message: "hourFrom と hourTo は、いっしょに書きます" });
    }
  });
export type When = z.infer<typeof When>;

// ── 場面と台本つきの台詞 ───────────────────────────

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
  /** 山場のあと、次の約束をして終える。 */
  "closing",
]);
export type BeatTrigger = z.infer<typeof BeatTrigger>;

/**
 * 台本つきの台詞。
 * 本文の {i} は、つくり手の一人称（見た目の性別に合わせて、性格の型の firstPerson から選ぶ）に、
 * {call} は、利用者の呼び方に置き換わる。{call} を含む台詞には、声を付けない（事前に録れないため）。
 */
export const ScriptedLine = z.object({
  text: z.string().min(1),
  emotion: Emotion,
  /** 省くと 2（はっきり）。 */
  intensity: Intensity.default(2),
  gesture: Gesture.optional(),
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
  /** 追加の条件。省くと、きっかけだけで成り立つ。 */
  when: When.optional(),
  /** AIモデルへの指示。人物と記憶は別に付く。何を言うかでなく、何をするかを書く。 */
  directive: z.string().min(1),
  /** 台本つきの台詞。あれば、AIモデルを呼ばずにこれを出す。 */
  scripted: z.array(ScriptedLine).default([]),
});
export type Beat = z.infer<typeof Beat>;

/** content/fronts/<入口>/beats/*.json は、場面の配列。 */
export const BeatsFile = z.array(Beat);
export type BeatsFile = z.infer<typeof BeatsFile>;

// ── 最初の5分の台詞（content/fronts/<入口>/first-session/lines.json） ──────────

export const FirstSessionLine = ScriptedLine.extend({
  /** 台詞の番号。「<性格の型>_<名前>」。 */
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /** 言うのは、この性格の型。 */
  personality: PersonalityId,
  /** 台本の場面（meet、intro、call、ask …）。 */
  scene: z.string().regex(/^[a-z][a-z0-9_]*$/),
});
export type FirstSessionLine = z.infer<typeof FirstSessionLine>;

export const FirstSessionFile = z.object({
  front: FrontId,
  note: z.string().optional(),
  lines: z.array(FirstSessionLine).min(1),
  /** 質問の選択肢など。入口ごとに形が違うので、ここでは中身を検査しない。 */
  choices: z.record(z.string(), z.unknown()),
  /** 最初に作る品目。 */
  recipes: z.record(z.string(), z.string()).optional(),
  /** 最初に出社する社員（公式の人物の番号）。率いる入口だけ。 */
  firstStaff: z.string().optional(),
  /** その場で作る台詞への指示。 */
  dynamic: z.record(z.string(), z.string()),
});
export type FirstSessionFile = z.infer<typeof FirstSessionFile>;

// ── 絆（content/bond.json） ──────────────────────

export const BondFile = z
  .object({
    note: z.string().optional(),
    /** 1日の区切り（日本時間の時刻）。 */
    dayStartHourJst: hour,
    /** 点は減らない。来なかった日に、何も起きない。 */
    decays: z.literal(false),
    sources: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z][a-z0-9_]*$/),
          points: z.number().int().positive(),
          /** 1日に、この種類で入る点の上限。null は上限なし。 */
          dailyCap: z.number().int().positive().nullable(),
          label: z.string().min(1),
        }),
      )
      .min(1),
    /** 10段の、はじめの点。1段目は 0。 */
    levels: z.array(z.number().int().nonnegative()).length(10),
    /** 目安。数字を変えたら、ここも直す。 */
    expected: z.object({
      note: z.string().optional(),
      typicalPointsPerDay: z.number().int().positive(),
      dayReached: z.record(z.string(), z.number().int().positive()),
    }),
    unlocks: z.array(z.object({ level: z.number().int().min(1).max(10), what: z.string().min(1) })),
  })
  .superRefine((file, ctx) => {
    if (file.levels[0] !== 0) ctx.addIssue({ code: "custom", path: ["levels", 0], message: "1段目は 0 から始めます" });
    file.levels.forEach((points, index) => {
      const before = file.levels[index - 1];
      if (before !== undefined && points <= before) {
        ctx.addIssue({ code: "custom", path: ["levels", index], message: "段の点は、増えていく順に並べます" });
      }
    });
  });
export type BondFile = z.infer<typeof BondFile>;

// ── 親密の絵が出る状況（content/situations.json） ────────────

/** 親密の絵1枚が、いつ出るか。 */
export const Moment = z.object({
  /** その絵の番号（絵の目録の close の絵と同じ）。 */
  id: SpriteId,
  /** 段（1：気を許す、2：甘える・すねる、3：やきもち・本音、4：特別）。 */
  tier: z.number().int().min(1).max(4),
  minBond: z.number().int().min(1).max(10),
  emotion: Emotion,
  intensity: Intensity,
  outfit: Outfit,
  /** AIモデルに見せる、どんな顔か。 */
  label: z.string().min(1),
  /** 図鑑の影の枠に出す手がかり。条件そのものは見せない。 */
  hint: z.string().min(1),
  /** 出る条件。空にはできない。 */
  when: When.refine((when) => Object.keys(when).length > 0, "条件が空です"),
});
export type Moment = z.infer<typeof Moment>;

export const SituationsFile = z
  .object({
    note: z.string().optional(),
    rules: z.object({
      /** 1回の訪問で、新しく出す顔の数の上限。 */
      maxNewPerVisit: z.number().int().positive(),
      /** AIモデルに見せる候補の数の上限。 */
      candidatesShownToModel: z.number().int().positive(),
      /** 来なかったことを責める表情と台詞は、作らない。 */
      blameForAbsence: z.literal("never"),
    }),
    /** 相手の発言の種類。AIモデルが、返事の1行目で選ぶ。 */
    userActs: z.array(z.object({ id: UserActId, label: z.string().min(1) })).min(1),
    moments: z.array(Moment).min(1),
  })
  .superRefine((file, ctx) => {
    const acts = new Set<string>();
    file.userActs.forEach((act, index) => {
      if (acts.has(act.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["userActs", index, "id"],
          message: `発言の種類が重なっています：${act.id}`,
        });
      }
      acts.add(act.id);
    });
    const ids = new Set<string>();
    file.moments.forEach((moment, index) => {
      if (ids.has(moment.id)) {
        ctx.addIssue({ code: "custom", path: ["moments", index, "id"], message: `番号が重なっています：${moment.id}` });
      }
      ids.add(moment.id);
      for (const act of [moment.when.userAct ?? []].flat()) {
        if (!acts.has(act)) {
          ctx.addIssue({
            code: "custom",
            path: ["moments", index, "when", "userAct"],
            message: `発言の種類の一覧にありません：${act}`,
          });
        }
      }
    });
  });
export type SituationsFile = z.infer<typeof SituationsFile>;

// ── 服（content/outfits.json） ─────────────────────

export const OutfitsFile = z.object({
  note: z.string().optional(),
  default: Outfit,
  rules: z.array(
    z.object({
      outfit: Outfit,
      scene: SceneKind,
      label: z.string().min(1),
      when: When,
      /** この服で言う台詞の数の上限。 */
      maxLines: z.number().int().positive().optional(),
    }),
  ),
  /** 条件が重なったときの、優先の順。 */
  priority: z.array(Outfit),
});
export type OutfitsFile = z.infer<typeof OutfitsFile>;

// ── 出してはいけない言い方（content/prompts/director/banned.json） ────────

const RegexSource = z
  .string()
  .min(1)
  .refine((source) => {
    try {
      new RegExp(source);
      return true;
    } catch {
      return false;
    }
  }, "正規表現として読めません");

export const BannedFile = z.object({
  note: z.string().optional(),
  /** お金、購入、応援のお願い。 */
  money: z.array(RegexSource).min(1),
  /** 秘書と社員が言ってよい言葉（コイン）。 */
  moneyAllowedForSecretary: z.array(z.string()),
  /** 来なかったことを責める、寂しさで引き止める。 */
  blame: z.array(RegexSource).min(1),
  /** 人間としての過去を語る。 */
  humanClaims: z.array(RegexSource).min(1),
  /** 当たったときの作り直しの指示。 */
  regenerateHint: z.string().min(1),
});
export type BannedFile = z.infer<typeof BannedFile>;
