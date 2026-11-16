// 命令。利用者の意図。POST /api/command に、冪等キーつきで1つずつ送る。
// サーバーは毎回、認可・上限・残高を確かめる。画面の表示制御は認可ではない。
// 命令を足すときは、ここに1つ足し、apps/server/src/commands/ に処理を1ファイル足す。
import { z } from "zod";
import { FrontId, Quality, Yen } from "./common.ts";
import {
  AgencyId,
  AgentId,
  CommandId,
  HomeId,
  ItemId,
  PersonaId,
  ProjectId,
  QuestionId,
  RecipeId,
  SkuId,
  StudioId,
  WorkId,
} from "./ids.ts";

const omakase = z.literal("omakase");

export const Command = z.discriminatedUnion("type", [
  // ── はじめに ──
  /** 18歳以上の申告と、規約・国外での処理への同意。これが済むまで、ほかの命令は通らない。 */
  z.object({ type: z.literal("profile.accept"), adult: z.literal(true), consentVersion: z.string() }),
  z.object({ type: z.literal("home.create"), front: FrontId, leadPersonaId: PersonaId }),
  z.object({ type: z.literal("home.activate"), homeId: HomeId }),
  z.object({ type: z.literal("home.set_daily_auto"), homeId: HomeId, on: z.boolean() }),
  /** 呼び方。agentId を省くと、全員に効く。 */
  z.object({
    type: z.literal("profile.set_call_name"),
    agentId: AgentId.optional(),
    callName: z.string().min(1).max(20),
  }),

  // ── 話す・答える ──
  z.object({ type: z.literal("talk"), agentId: AgentId, text: z.string().min(1).max(1000) }),
  z.object({ type: z.literal("question.answer"), questionId: QuestionId, optionId: z.union([z.string(), omakase]) }),

  // ── 作る・出す ──
  z.object({
    type: z.literal("project.start"),
    homeId: HomeId,
    recipeId: z.union([RecipeId, omakase]),
    /** 言葉での頼みごと。省くと、つくり手が決める。 */
    brief: z.string().max(500).optional(),
    quality: Quality.default("standard"),
    /** 省くと、編成もおまかせ。 */
    agentIds: z.array(AgentId).optional(),
  }),
  /** 同じ仕事を、2つの派遣元に頼んで比べる（率いる）。 */
  z.object({
    type: z.literal("project.compare"),
    homeId: HomeId,
    recipeId: RecipeId,
    brief: z.string().max(500).optional(),
    agencyIds: z.array(AgencyId).length(2),
  }),
  z.object({ type: z.literal("project.cancel"), projectId: ProjectId }),
  z.object({ type: z.literal("work.release"), workId: WorkId }),
  z.object({ type: z.literal("work.withdraw"), workId: WorkId }),

  // ── 広げる（コイン） ──
  z.object({ type: z.literal("shop.buy_studio"), homeId: HomeId, studioId: StudioId }),
  z.object({ type: z.literal("shop.buy_item"), homeId: HomeId, itemId: ItemId, agentId: AgentId.optional() }),
  z.object({ type: z.literal("shop.hire"), homeId: HomeId, personaId: PersonaId }),
  z.object({ type: z.literal("agent.set_agency"), agentId: AgentId, agencyId: AgencyId }),

  // ── 広場 ──
  z.object({ type: z.literal("plaza.cheer"), workId: WorkId }),
  z.object({
    type: z.literal("plaza.comment"),
    workId: WorkId,
    presetId: z.string().optional(),
    text: z.string().max(140).optional(),
  }),
  z.object({ type: z.literal("plaza.buy"), workId: WorkId }),
  z.object({ type: z.literal("plaza.follow"), handle: z.string(), on: z.boolean() }),
  z.object({ type: z.literal("plaza.report"), workId: WorkId, reason: z.string().max(200) }),

  // ── 支払いと設定 ──
  /** 決済のページの行き先を返す。購入の確定は、決済からの通知で行う。 */
  z.object({ type: z.literal("billing.checkout"), sku: SkuId }),
  z.object({ type: z.literal("billing.portal") }),
  z.object({ type: z.literal("settings.set_spend_cap"), yen: Yen }),
  z.object({ type: z.literal("settings.set_handle"), handle: z.string().regex(/^[a-z0-9][a-z0-9-]{2,19}$/) }),
  z.object({ type: z.literal("notifications.subscribe"), subscription: z.unknown() }),
]);
export type Command = z.infer<typeof Command>;
export type CommandType = Command["type"];

export const CommandEnvelope = z.object({ commandId: CommandId, command: Command });
export type CommandEnvelope = z.infer<typeof CommandEnvelope>;

/** 利用者に見せる理由。内部の診断は、ここに入れない。 */
export const CommandErrorCode = z.enum([
  "not_accepted",
  "not_found",
  "invalid",
  "locked",
  "not_enough_energy",
  "not_enough_coins",
  "daily_limit",
  "spend_cap",
  "blocked_content",
  "stopped",
  "busy",
]);
export type CommandErrorCode = z.infer<typeof CommandErrorCode>;

export const CommandResult = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    /** 命令によって返るもの。例：決済の行き先、作った拠点や仕事の番号。 */
    data: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    ok: z.literal(false),
    code: CommandErrorCode,
    /** つくり手や画面が、そのまま言える一文。 */
    message: z.string(),
  }),
]);
export type CommandResult = z.infer<typeof CommandResult>;
