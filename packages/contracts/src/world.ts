// 画面の元データ。GET /api/view が返す、いまの世界の写し。
// 画面はこれを最初に1回受け取り、あとは出来事（events.ts）で更新する。
import { z } from "zod";
import { Economy } from "./catalogue.ts";
import {
  Activity,
  ArtifactKind,
  Coins,
  FrontId,
  Intensity,
  IsoTime,
  MilliEnergy,
  PersonaRole,
  Primitive,
  Quality,
  Ratio,
  ViewerKind,
  Yen,
} from "./common.ts";
import {
  AgencyId,
  AgentId,
  ArtifactId,
  Emotion,
  HomeId,
  ItemId,
  MilestoneId,
  PersonaId,
  PlanId,
  ProjectId,
  QuestionId,
  RecipeId,
  RelationId,
  SpriteId,
  StepId,
  UserId,
  VenueId,
  VoiceId,
  WorkId,
} from "./ids.ts";
import { HarbourView } from "./harbour.ts";
import { LookRef, PersonalityChoice } from "./parts.ts";
import { StaffView } from "./staff.ts";

export const ArtifactRef = z.object({
  id: ArtifactId,
  kind: ArtifactKind,
  url: z.string(),
  mime: z.string(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  seconds: z.number().positive().optional(),
});
export type ArtifactRef = z.infer<typeof ArtifactRef>;

export const Meter = z.object({ level: z.number().int().min(1), points: z.number().int().nonnegative() });
export type Meter = z.infer<typeof Meter>;

export const AgentView = z.object({
  id: AgentId,
  role: PersonaRole,
  /** 利用者が付けた名前。 */
  name: z.string(),
  /** 公式の人物から作ったときの、その番号。 */
  personaId: PersonaId.optional(),
  /** 見た目。content の100人のどれか、または利用者が持ち込んだもの（本人にだけ見える）。 */
  look: LookRef,
  /** 性格。型の番号、または利用者が自分で書いた口調。 */
  personality: PersonalityChoice,
  voiceId: VoiceId.optional(),
  /** 利用者との関係。推しだけ。 */
  relationId: RelationId.optional(),
  agencyId: AgencyId,
  /** この人物が利用者を呼ぶ名前。 */
  callName: z.string(),
  activity: Activity,
  /** いまやっていることの一行。本当の途中経過から作る。 */
  note: z.string().optional(),
  /** いまの感情と強さ。 */
  emotion: Emotion,
  intensity: Intensity,
  /** いま出している絵。 */
  spriteId: SpriteId.optional(),
  /** 絆（推しと秘書）。点は減らない。 */
  bond: Meter.optional(),
  /** 実力。 */
  craft: Meter.optional(),
  /** 覚えている力（技能）。 */
  skills: z.array(Primitive),
  /** 出たことのある絵（図鑑）。 */
  gallery: z.array(SpriteId),
});
export type AgentView = z.infer<typeof AgentView>;

export const StepView = z.object({
  id: StepId,
  /** 並べて動く段のとき、何番目か。 */
  index: z.number().int().nonnegative().optional(),
  label: z.string(),
  state: z.enum(["waiting", "running", "done", "failed"]),
  ratio: Ratio.optional(),
  agentId: AgentId.optional(),
  /** 途中経過の本物。 */
  preview: ArtifactRef.optional(),
});
export type StepView = z.infer<typeof StepView>;

export const ProjectView = z.object({
  id: ProjectId,
  recipeId: RecipeId,
  quality: Quality,
  title: z.string().optional(),
  state: z.enum(["running", "waiting_answer", "completed", "failed", "cancelled"]),
  steps: z.array(StepView),
  agentIds: z.array(AgentId),
  startedAt: IsoTime,
  workId: WorkId.optional(),
});
export type ProjectView = z.infer<typeof ProjectView>;

export const QuestionView = z.object({
  id: QuestionId,
  projectId: ProjectId,
  agentId: AgentId,
  prompt: z.string(),
  options: z
    .array(z.object({ id: z.string(), label: z.string() }))
    .min(2)
    .max(3),
  /** おすすめ。「おまかせ」と期限切れのとき、これになる。 */
  recommended: z.string(),
  expiresAt: IsoTime,
});
export type QuestionView = z.infer<typeof QuestionView>;

/** 街の評。docs/04-town-and-market.md の3。 */
export const Review = z.object({
  scores: z.object({
    fun: z.number().int().min(0).max(100),
    original: z.number().int().min(0).max(100),
    finish: z.number().int().min(0).max(100),
    clear: z.number().int().min(0).max(100),
    moving: z.number().int().min(0).max(100),
  }),
  good: z.string(),
  hint: z.string(),
  tags: z.array(z.string()),
  source: z.enum(["model", "local"]).optional(),
  /** 評価のとき見ていないもの（例：音そのもの）。評に明記する。 */
  notJudged: z.array(z.string()).default([]),
});
export type Review = z.infer<typeof Review>;

/** 反応の数。AI住民と人を、いつも分けて持つ。 */
export const Tally = z.object({
  views: z.number().int().nonnegative(),
  likes: z.number().int().nonnegative(),
  buys: z.number().int().nonnegative(),
});
export type Tally = z.infer<typeof Tally>;

export const WorkView = z.object({
  id: WorkId,
  homeId: HomeId,
  recipeId: RecipeId,
  title: z.string(),
  viewer: ViewerKind,
  cover: ArtifactRef.optional(),
  parts: z.array(ArtifactRef),
  agentIds: z.array(AgentId),
  /** blocked は検査を通らなかったもの。拠点の中でだけ見られる。 */
  state: z.enum(["private", "released", "blocked"]),
  completedAt: IsoTime,
  releasedAt: IsoTime.optional(),
  venue: VenueId.optional(),
  publicUrl: z.string().optional(),
  residents: Tally,
  humans: Tally,
  coins: Coins,
  review: Review.optional(),
});
export type WorkView = z.infer<typeof WorkView>;

export const HomeView = z.object({
  id: HomeId,
  front: FrontId,
  /** 推し、または秘書。 */
  leadAgentId: AgentId,
  agents: z.array(AgentView),
  projects: z.array(ProjectView),
  questions: z.array(QuestionView),
  /** 新しい順に、直近のものだけ。全部は別の経路で読む。 */
  works: z.array(WorkView),
  primitives: z.array(Primitive),
  recipes: z.array(RecipeId),
  recipePrices: Economy.shape.recipePrices.optional(),
  canPublishExternal: z.boolean().optional(),
  items: z.array(ItemId),
  milestones: z.array(MilestoneId),
  /** 毎日ひとつ、おまかせで作るか。 */
  dailyAuto: z.boolean(),
});
export type HomeView = z.infer<typeof HomeView>;

export const WalletView = z.object({
  milliEnergy: MilliEnergy.nonnegative(),
  coins: Coins.nonnegative(),
  planId: PlanId,
  talksLeftToday: z.number().int().nonnegative(),
  voicedLinesLeftToday: z.number().int().nonnegative(),
});
export type WalletView = z.infer<typeof WalletView>;

export const ProfileView = z.object({
  userId: UserId,
  displayName: z.string(),
  /** 公開ページでの名前。 */
  handle: z.string().optional(),
  /** 18歳以上と申告し、同意したか。していなければ、何も始められない。 */
  accepted: z.boolean(),
  consentVersion: z.string().optional(),
  monthlySpendCapYen: Yen,
});
export type ProfileView = z.infer<typeof ProfileView>;

export const WorldView = z.object({
  v: z.literal(1),
  profile: ProfileView,
  wallet: WalletView,
  homes: z.array(HomeView).max(2),
  activeHomeId: HomeId.optional(),
  /** 汐灯港の本。港をサーバーにつないだ環境でだけ入る。 */
  harbour: HarbourView.optional(),
  /** 社員（AIエージェント）の作品と頼み。社員をサーバーにつないだ環境でだけ入る（T-096）。 */
  staff: StaffView.optional(),
  /** ここまでの出来事は、この写しに入っている。続きは /api/stream?after= で受け取る。 */
  lastSeq: z.number().int().nonnegative(),
  serverTime: IsoTime,
});
export type WorldView = z.infer<typeof WorldView>;
