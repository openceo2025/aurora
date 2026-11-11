// 出来事。サーバーが確定させた過去形の事実。GET /api/stream（SSE）で流れる。
//
// - 配り方は「少なくとも1回」。画面は id で重複を捨て、seq の続きから再開する。
// - 知らない type は、無視して進む。
// - 形を壊す変更は、新しい v と移行の方針が要る。
// - 台詞を1字ずつ流す分（SSE の "delta"）は、ここに入れない。保存せず、通し番号も付けない。
//   確定した台詞が agent.line で届く。
import { z } from "zod";
import { Activity, Coins, Expression, IsoTime, MilliEnergy, Primitive, Ratio } from "./common.ts";
import {
  AgentId,
  BeatId,
  EventId,
  HomeId,
  ItemId,
  LineId,
  MilestoneId,
  ProjectId,
  QuestionId,
  RecipeId,
  ResidentId,
  StepId,
  VenueId,
  WorkId,
} from "./ids.ts";
import { ArtifactRef, Meter, QuestionView, Review, WorkView } from "./world.ts";

const stepRef = { projectId: ProjectId, stepId: StepId, index: z.number().int().nonnegative().optional() };

export const Event = z.discriminatedUnion("type", [
  // ── つくり手 ──
  z.object({
    type: z.literal("agent.line"),
    agentId: AgentId,
    lineId: LineId,
    text: z.string(),
    expression: Expression,
    voice: ArtifactRef.optional(),
    beatId: BeatId.optional(),
  }),
  z.object({
    type: z.literal("agent.activity"),
    agentId: AgentId,
    activity: Activity,
    note: z.string().optional(),
    projectId: ProjectId.optional(),
    stepId: StepId.optional(),
  }),
  z.object({ type: z.literal("agent.joined"), agentId: AgentId }),
  z.object({ type: z.literal("bond.changed"), agentId: AgentId, bond: Meter }),
  z.object({ type: z.literal("craft.changed"), agentId: AgentId, craft: Meter }),

  // ── 仕事 ──
  z.object({
    type: z.literal("project.started"),
    projectId: ProjectId,
    recipeId: RecipeId,
    agentIds: z.array(AgentId),
  }),
  z.object({ type: z.literal("step.started"), ...stepRef, agentId: AgentId.optional(), label: z.string() }),
  z.object({ type: z.literal("step.progress"), ...stepRef, ratio: Ratio.optional(), preview: ArtifactRef.optional() }),
  z.object({ type: z.literal("step.completed"), ...stepRef, preview: ArtifactRef.optional() }),
  z.object({ type: z.literal("step.failed"), ...stepRef, willRetry: z.boolean() }),
  z.object({ type: z.literal("question.asked"), question: QuestionView }),
  z.object({
    type: z.literal("question.resolved"),
    questionId: QuestionId,
    optionId: z.string(),
    by: z.enum(["user", "agent"]),
  }),
  z.object({ type: z.literal("project.failed"), projectId: ProjectId, refundedMilliEnergy: MilliEnergy.nonnegative() }),
  z.object({ type: z.literal("project.cancelled"), projectId: ProjectId }),

  // ── 作品と街 ──
  z.object({ type: z.literal("work.completed"), projectId: ProjectId, work: WorkView }),
  z.object({ type: z.literal("work.released"), workId: WorkId, venue: VenueId, publicUrl: z.string().optional() }),
  z.object({ type: z.literal("work.blocked"), workId: WorkId, reason: z.string() }),
  z.object({ type: z.literal("work.withdrawn"), workId: WorkId }),
  z.object({ type: z.literal("market.review"), workId: WorkId, review: Review }),
  z.object({
    type: z.literal("market.reaction"),
    workId: WorkId,
    /** resident は AI住民、human は人。画面で必ず見分けられるようにする。 */
    from: z.enum(["resident", "human"]),
    residentId: ResidentId.optional(),
    name: z.string(),
    kind: z.enum(["view", "like", "buy", "comment"]),
    text: z.string().optional(),
    coins: Coins.nonnegative().optional(),
  }),

  // ── 残高と持ち物 ──
  z.object({
    type: z.literal("wallet.changed"),
    milliEnergy: MilliEnergy.nonnegative(),
    coins: Coins.nonnegative(),
    reason: z.string(),
  }),
  z.object({
    type: z.literal("unlock.granted"),
    primitives: z.array(Primitive).default([]),
    recipes: z.array(RecipeId).default([]),
    items: z.array(ItemId).default([]),
  }),
  z.object({
    type: z.literal("milestone.reached"),
    milestoneId: MilestoneId,
    agentId: AgentId.optional(),
    still: ArtifactRef.optional(),
  }),

  // ── その他 ──
  z.object({ type: z.literal("notice"), level: z.enum(["info", "warning"]), text: z.string() }),
]);
export type Event = z.infer<typeof Event>;
export type EventType = Event["type"];

/** 出来事の封筒。通し番号は利用者ごと。 */
export const EventEnvelope = z.object({
  id: EventId,
  seq: z.number().int().positive(),
  v: z.literal(1),
  at: IsoTime,
  homeId: HomeId.optional(),
  event: Event,
});
export type EventEnvelope = z.infer<typeof EventEnvelope>;
