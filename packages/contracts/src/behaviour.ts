// つくり手のふるまいの、データの形。仕様は docs/director.md、データは content/ にある。
//   場面（content/fronts/<入口>/beats）、台本つきの台詞、最初の5分の台詞（first-session/lines.json）、
//   絆（bond.json）、親密の絵が出る状況（situations.json）、服（outfits.json）、出してはいけない言い方（banned.json）
import { z } from "zod";
import { Field, FrontId, Intensity, Outfit, PersonaRole } from "./common.ts";
import { BeatId, Emotion, Gesture, PersonalityId, RecipeId, SpriteId, UserActId } from "./ids.ts";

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
 * 台本つきの台詞の本文で使える記号。サーバーが、台詞を出す前に置き換える（docs/director.md の1）。
 *   {i}    つくり手の一人称。見た目の性別に合わせて、性格の型の firstPerson から選ぶ。
 *   {call} 利用者の呼び方（利用者が選んだもの）。
 *   {self} つくり手自身の名前（利用者が付けたもの）。
 * {name} は、ここでは使えない。呼び方の提案（Personality.callNames）で、「利用者の名前」の意味に使っているため。
 */
export const SCRIPT_TOKENS = ["i", "call", "self"] as const;
export type ScriptToken = (typeof SCRIPT_TOKENS)[number];

/** 声を付けられない記号。利用者が決める言葉は、事前に録った声に入れられない。 */
const VOICELESS_TOKENS: readonly ScriptToken[] = ["call", "self"];

const ScriptedLineShape = z.object({
  text: z.string().min(1),
  emotion: Emotion,
  /** 省くと 2（はっきり）。 */
  intensity: Intensity.default(2),
  gesture: Gesture.optional(),
  /**
   * 事前に声を録る台詞か。省くと false。{call} か {self} を含む台詞は、録れない。
   * 声は部品（Voice）で、性格の型と別に選ぶので、音声は声ごとにある：assets/voice/<声の番号>/<入口>/<台詞の番号>.ogg（docs/director.md の1）。
   */
  voiced: z.boolean().default(false),
  /** 前の形（音声の道筋。性格の型ごとに声が1つだと決めつけていた）。いまは voiced を使う。 */
  voice: z.never({ error: "voice は使えません。声を録る台詞は voiced: true と書きます" }).optional(),
});

/** 本文の記号と、声の組み合わせを検査する。落ちる理由を、（場所、文）の並びで返す。 */
function scriptProblems(line: { text: string; voiced: boolean }): { path: string; message: string }[] {
  const problems: { path: string; message: string }[] = [];
  const used = new Set<string>();
  for (const match of line.text.matchAll(/\{([^{}]*)\}/g)) used.add(match[1] ?? "");
  const known: readonly string[] = SCRIPT_TOKENS;
  for (const token of used) {
    if (!known.includes(token)) {
      const allowed = SCRIPT_TOKENS.map((name) => `{${name}}`).join("、");
      problems.push({ path: "text", message: `使えない記号です：{${token}}（使えるのは ${allowed}）` });
    }
  }
  if (/[{}]/.test(line.text.replace(/\{[^{}]*\}/g, ""))) {
    problems.push({ path: "text", message: "記号の { か } が、閉じていません" });
  }
  if (line.voiced) {
    for (const token of VOICELESS_TOKENS) {
      if (used.has(token)) {
        problems.push({
          path: "voiced",
          message: `{${token}} を含む台詞には、声を付けられません（事前に録れないため）`,
        });
      }
    }
  }
  return problems;
}

/**
 * 台本つきの台詞。
 * 本文には、SCRIPT_TOKENS の記号（{i}、{call}、{self}）を書ける。{call} か {self} を含む台詞には、声を付けない。
 * つくり手は、利用者が名前を付けるので、声のある台詞の中で、自分の名前を言わない（名前は、会話の窓に出る）。
 */
export const ScriptedLine = ScriptedLineShape.superRefine((line, ctx) => {
  for (const problem of scriptProblems(line)) {
    ctx.addIssue({ code: "custom", path: [problem.path], message: problem.message });
  }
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

const FIELD_SUFFIX = new RegExp(`_(${Field.options.join("|")})$`);

export const FirstSessionLine = ScriptedLineShape.extend({
  /** 台詞の番号。「<性格の型>_<名前>」。得意分野つきの台詞は「<性格の型>_<名前>_<得意分野>」。 */
  id: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /** 言うのは、この性格の型。 */
  personality: PersonalityId,
  /** 台本の場面（meet、intro、call、ask …）。 */
  scene: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /**
   * 推しの台詞で、得意分野（何を作るか）に触れるもの。省くと、どの得意分野でも使う。
   * 推しの台詞は、性格の型×得意分野で書く（口調は性格、何を作るかは得意分野。T-029）。
   */
  field: Field.optional(),
}).superRefine((line, ctx) => {
  for (const problem of scriptProblems(line)) {
    ctx.addIssue({ code: "custom", path: [problem.path], message: problem.message });
  }
  if (line.field !== undefined && !line.id.endsWith(`_${line.field}`)) {
    ctx.addIssue({
      code: "custom",
      path: ["id"],
      message: `得意分野つきの台詞の番号は、_${line.field} で終わります`,
    });
  }
  if (line.field === undefined && FIELD_SUFFIX.test(line.id)) {
    ctx.addIssue({
      code: "custom",
      path: ["field"],
      message: "番号が得意分野で終わる台詞には、field を書きます",
    });
  }
});
export type FirstSessionLine = z.infer<typeof FirstSessionLine>;

/** 推しの最初の5分で、得意分野ごとに決まるもの。性格の型では変えない（好みの答えが、品目の作りに実際に効くため）。 */
export const OshiFieldChoices = z.strictObject({
  /** 場面4「あなたのこと」で選べる言葉。 */
  ask: z.array(z.string().min(1)).length(4),
  /** 答えがないときに使う、推しの題。 */
  ownTheme: z.string().min(1),
  /** 場面6の好みの選択肢。1つ目が、推しが自分で決めるときの答え。「おまかせ」は画面が足す。 */
  fork: z.array(z.string().min(1)).length(2),
});
export type OshiFieldChoices = z.infer<typeof OshiFieldChoices>;

/** 推しの choices。得意分野（song、art、story）の3つとも要る。 */
export const OshiFirstSessionChoices = z.record(Field, OshiFieldChoices);
export type OshiFirstSessionChoices = z.infer<typeof OshiFirstSessionChoices>;

/** 推しの recipes。得意分野ごとの、最初に作る品目。 */
export const OshiFirstSessionRecipes = z.record(Field, RecipeId);
export type OshiFirstSessionRecipes = z.infer<typeof OshiFirstSessionRecipes>;

export const FirstSessionFile = z
  .object({
    front: FrontId,
    note: z.string().optional(),
    lines: z.array(FirstSessionLine).min(1),
    /** 質問の選択肢など。推しは OshiFirstSessionChoices。率いるは、入口の台本が決める形（ここでは中身を検査しない）。 */
    choices: z.record(z.string(), z.unknown()),
    /** 最初に作る品目。推しは OshiFirstSessionRecipes（得意分野ごと）。 */
    recipes: z.record(z.string(), z.string()).optional(),
    /** 最初に出社する社員（公式の人物の番号）。率いる入口だけ。 */
    firstStaff: z.string().optional(),
    /** その場で作る台詞への指示。 */
    dynamic: z.record(z.string(), z.string()),
  })
  .superRefine((file, ctx) => {
    const nested = (path: (string | number)[], result: z.ZodSafeParseResult<unknown>) => {
      if (result.success) return;
      for (const issue of result.error.issues) {
        ctx.addIssue({ code: "custom", path: [...path, ...issue.path], message: issue.message });
      }
    };
    if (file.front === "oshi") {
      nested(["choices"], OshiFirstSessionChoices.safeParse(file.choices));
      if (file.recipes === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["recipes"],
          message: "推しの最初の5分には、得意分野ごとの品目が要ります",
        });
      } else {
        nested(["recipes"], OshiFirstSessionRecipes.safeParse(file.recipes));
      }
    } else {
      file.lines.forEach((line, index) => {
        if (line.field !== undefined) {
          ctx.addIssue({
            code: "custom",
            path: ["lines", index, "field"],
            message: "得意分野つきの台詞は、推しの入口だけです",
          });
        }
      });
    }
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
