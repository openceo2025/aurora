// 命令。利用者の意図。POST /api/command に、冪等キーつきで1つずつ送る。
// サーバーは毎回、認可・上限・残高を確かめる。画面の表示制御は認可ではない。
// 命令を足すときは、ここに1つ足し、apps/server/src/commands/ に処理を1ファイル足す。
import { z } from "zod";
import { FrontId, MilliEnergy, Quality, Yen } from "./common.ts";
import {
  AgencyId,
  AgentId,
  CommandId,
  HomeId,
  ItemId,
  ProjectId,
  QuestionId,
  RecipeId,
  SkuId,
  StudioId,
  WorkId,
} from "./ids.ts";
import {
  HarbourBody,
  HarbourBrief,
  HarbourCompanyId,
  HarbourConsultId,
  HarbourFace,
  HarbourFurnitureId,
  HarbourGreeting,
  HarbourImport,
  HarbourKind,
  HarbourName,
  HarbourPlayer,
  HarbourPlotId,
  HarbourPortrait,
  HarbourPreference,
  HarbourSay,
  HarbourTitle,
  HarbourTone,
  HarbourTurnId,
  HarbourWorkId,
} from "./harbour.ts";
import { AgentBuild, LaunchLookId } from "./parts.ts";
import {
  StaffAnswer,
  StaffAsk,
  StaffRunId,
  StaffSay,
  StaffTrialReport,
  StaffWorkId,
  staffTrialLimit,
} from "./staff.ts";

const omakase = z.literal("omakase");

export const Command = z.discriminatedUnion("type", [
  // ── はじめに ──
  /** 18歳以上の申告と、規約・国外での処理への同意。これが済むまで、ほかの命令は通らない。 */
  z.object({ type: z.literal("profile.accept"), adult: z.literal(true), consentVersion: z.string() }),
  /** 拠点を作る。つくり手（推し、秘書）は、見た目・性格・声・関係・名前・得意分野の組み合わせで決まる。 */
  z.object({ type: z.literal("home.create"), front: FrontId, build: AgentBuild }),
  z.object({ type: z.literal("home.activate"), homeId: HomeId }),
  z.object({ type: z.literal("home.change_secretary"), homeId: HomeId, lookId: LaunchLookId }),
  z.object({ type: z.literal("home.set_daily_auto"), homeId: HomeId, on: z.boolean() }),
  /** つくり手の名前を変える。 */
  z.object({ type: z.literal("agent.rename"), agentId: AgentId, name: z.string().trim().min(1).max(20) }),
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
    expectedMilliEnergy: MilliEnergy.nonnegative().optional(),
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
  z.object({ type: z.literal("work.publish_external"), workId: WorkId }),
  z.object({ type: z.literal("work.withdraw"), workId: WorkId }),

  // ── 汐灯港（harbour.ts） ──
  // 知らない項目を持つ命令は通さない。コインや残高を、画面から申告させない。
  /** 社員に企画を頼む。文章はサーバーが作る。 */
  z.strictObject({
    type: z.literal("harbour.commission"),
    workId: HarbourWorkId,
    companyId: HarbourCompanyId,
    kind: HarbourKind,
    brief: HarbourBrief,
  }),
  /** 作品の題名・本文を直す。 */
  z.strictObject({
    type: z.literal("harbour.edit"),
    workId: HarbourWorkId,
    title: HarbourTitle,
    body: HarbourBody,
  }),
  /** 作品を街に出す。お祝いのコインはサーバーが台帳に付ける。 */
  z.strictObject({ type: z.literal("harbour.release"), workId: HarbourWorkId }),
  /** 社員に話す。相談がなければ作る。社員の返事はサーバーが作る（T-091）。 */
  z.strictObject({
    type: z.literal("harbour.talk"),
    consultId: HarbourConsultId,
    turnId: HarbourTurnId,
    companyId: HarbourCompanyId,
    text: HarbourSay,
  }),
  /** 社員の最後の企画で、作品を頼む。相談は閉じる。 */
  z.strictObject({ type: z.literal("harbour.accept_plan"), consultId: HarbourConsultId, workId: HarbourWorkId }),

  // ── 航海記録（T-098） ──
  // 進みは arrival → partners → founding → harbour。合わない命令は not_accepted。
  /** 記録を始める。名前を決めて、島に着く。 */
  z.strictObject({ type: z.literal("harbour.begin"), player: HarbourPlayer }),
  /** 老店主の話を聞いて、相棒に会う。 */
  z.strictObject({ type: z.literal("harbour.listen") }),
  z.strictObject({ type: z.literal("harbour.choose"), partner: HarbourFace }),
  z.strictObject({ type: z.literal("harbour.reconsider") }),
  /** 最初の会社を開く。開業支度金はサーバーが台帳に付ける。 */
  z.strictObject({ type: z.literal("harbour.found"), name: HarbourName }),
  z.strictObject({ type: z.literal("harbour.rename"), player: HarbourPlayer }),
  /** 歓迎のあいさつを見た。 */
  z.strictObject({ type: z.literal("harbour.greeted") }),
  /** 空地に会社を建てる。コインはサーバーが台帳から引く。 */
  z.strictObject({ type: z.literal("harbour.build"), plot: HarbourPlotId, name: HarbourName }),
  /** 家具を置く。 */
  z.strictObject({ type: z.literal("harbour.place"), item: HarbourFurnitureId }),
  /** 会社の社員を変える。立ち絵は、省けばそのまま、null なら外す。 */
  z.strictObject({
    type: z.literal("harbour.customize"),
    companyId: HarbourCompanyId,
    agent: HarbourName,
    face: HarbourFace,
    tone: HarbourTone,
    preference: HarbourPreference,
    greeting: HarbourGreeting.optional(),
    portrait: HarbourPortrait.nullable().optional(),
  }),
  /** 記録がないときだけ、端末の記録を取り込む。 */
  z.strictObject({ type: z.literal("harbour.import"), record: HarbourImport }),

  // ── 社員（AIエージェント。T-096） ──
  /** 社員に頼む。作品（作業場）がなければ作る。社員は道具を使って進め、最後に報告する。 */
  z.strictObject({
    type: z.literal("staff.ask"),
    runId: StaffRunId,
    workId: StaffWorkId,
    companyId: HarbourCompanyId,
    text: StaffAsk,
  }),
  /** 進めている頼みを止める。それまでのファイルは残る。 */
  z.strictObject({ type: z.literal("staff.stop"), runId: StaffRunId }),
  /** 進めている頼みに、口を挟む。言葉は、社員の次の呼び出しで渡す（T-099）。 */
  z.strictObject({ type: z.literal("staff.say"), runId: StaffRunId, text: StaffSay }),
  /** 社員の質問に答える。text を省くと「おまかせ」（社員がおすすめで決める。T-099）。 */
  z.strictObject({ type: z.literal("staff.answer"), runId: StaffRunId, text: StaffAnswer.optional() }),
  /** 社員が作ったものを、画面が動かした結果を返す。同じ回の結果は、最初の1つだけを使う（T-103）。 */
  z.strictObject({
    type: z.literal("staff.tried"),
    runId: StaffRunId,
    trial: z.number().int().min(1).max(staffTrialLimit),
    report: StaffTrialReport,
  }),
  /** 作品を街に出す。1作に1回、お祝いのコインはサーバーが台帳に付ける（T-098）。 */
  z.strictObject({ type: z.literal("staff.release"), workId: StaffWorkId }),

  // ── 広げる（コイン） ──
  z.object({ type: z.literal("shop.buy_studio"), homeId: HomeId, studioId: StudioId }),
  z.object({ type: z.literal("shop.buy_item"), homeId: HomeId, itemId: ItemId, agentId: AgentId.optional() }),
  /** 雇う。派遣会社で会った3人から選ぶ。社員の見た目・性格・声・名前を、組み合わせで決める。 */
  z.object({ type: z.literal("shop.hire"), homeId: HomeId, build: AgentBuild }),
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

  // ── 画面が届ける事実（ふるまいの判定に使う。サーバーは、持ち主と回数を確かめて受ける） ──
  /** 出来た作品を、最後まで見た・聴いた。 */
  z.object({ type: z.literal("work.report_viewed"), workId: WorkId }),
  /** 作品を、誰かに見せた（共有した）。 */
  z.object({ type: z.literal("work.report_shared"), workId: WorkId }),
  /** 作りかけの作品を押した。 */
  z.object({ type: z.literal("project.report_wip_tapped"), projectId: ProjectId }),
  /** 拠点の画面で、何もせずに過ごした秒数。 */
  z.object({ type: z.literal("home.report_idle"), homeId: HomeId, seconds: z.number().int().min(1).max(3600) }),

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
