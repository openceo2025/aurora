import { z } from "zod";

/** content の中で人が付ける名前。英小文字で始まり、英小文字・数字・下線。 */
const slug = <B extends string>(_brand: B) =>
  z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,47}$/)
    .brand<B>();

/** 実行時にサーバーが発行する番号（UUID）。 */
const uid = <B extends string>(_brand: B) => z.uuid().brand<B>();

// ── 実行時に発行するもの ─────────────────────────────
export const UserId = uid("UserId");
export type UserId = z.infer<typeof UserId>;
export const HomeId = uid("HomeId");
export type HomeId = z.infer<typeof HomeId>;
export const AgentId = uid("AgentId");
export type AgentId = z.infer<typeof AgentId>;
export const ProjectId = uid("ProjectId");
export type ProjectId = z.infer<typeof ProjectId>;
export const WorkId = uid("WorkId");
export type WorkId = z.infer<typeof WorkId>;
export const ArtifactId = uid("ArtifactId");
export type ArtifactId = z.infer<typeof ArtifactId>;
export const QuestionId = uid("QuestionId");
export type QuestionId = z.infer<typeof QuestionId>;
export const LineId = uid("LineId");
export type LineId = z.infer<typeof LineId>;
export const EventId = uid("EventId");
export type EventId = z.infer<typeof EventId>;
/** 命令の冪等キー。画面が発行する。 */
export const CommandId = uid("CommandId");
export type CommandId = z.infer<typeof CommandId>;

// ── content で決めるもの ────────────────────────────
export const PersonaId = slug("PersonaId");
export type PersonaId = z.infer<typeof PersonaId>;
export const AgencyId = slug("AgencyId");
export type AgencyId = z.infer<typeof AgencyId>;
export const StudioId = slug("StudioId");
export type StudioId = z.infer<typeof StudioId>;
export const RecipeId = slug("RecipeId");
export type RecipeId = z.infer<typeof RecipeId>;
export const StepId = slug("StepId");
export type StepId = z.infer<typeof StepId>;
export const VenueId = slug("VenueId");
export type VenueId = z.infer<typeof VenueId>;
export const PlaceId = slug("PlaceId");
export type PlaceId = z.infer<typeof PlaceId>;
export const ResidentId = slug("ResidentId");
export type ResidentId = z.infer<typeof ResidentId>;
export const ItemId = slug("ItemId");
export type ItemId = z.infer<typeof ItemId>;
export const BeatId = slug("BeatId");
export type BeatId = z.infer<typeof BeatId>;
export const PlanId = slug("PlanId");
export type PlanId = z.infer<typeof PlanId>;
export const SkuId = slug("SkuId");
export type SkuId = z.infer<typeof SkuId>;
export const MilestoneId = slug("MilestoneId");
export type MilestoneId = z.infer<typeof MilestoneId>;

// ── 人物の部品と、絵（docs/07-architecture.md の12） ─────────────
/** 見た目の番号。男 m001〜、女 f001〜。content/looks/ のファイル名と同じ。 */
export const LookId = slug("LookId");
export type LookId = z.infer<typeof LookId>;
/** 性格の型の番号。content/personalities/ のファイル名と同じ。 */
export const PersonalityId = slug("PersonalityId");
export type PersonalityId = z.infer<typeof PersonalityId>;
export const VoiceId = slug("VoiceId");
export type VoiceId = z.infer<typeof VoiceId>;
export const RelationId = slug("RelationId");
export type RelationId = z.infer<typeof RelationId>;
/** 絵の番号。目録（content/sprites.json）の中で、ただ1つ。 */
export const SpriteId = slug("SpriteId");
export type SpriteId = z.infer<typeof SpriteId>;
/** 感情の名前。使える値の一覧は、content/emotions.json が決める。 */
export const Emotion = slug("Emotion");
export type Emotion = z.infer<typeof Emotion>;
/** しぐさの名前（手をあごに当てる、など）。絵の目録が決める。 */
export const Gesture = slug("Gesture");
export type Gesture = z.infer<typeof Gesture>;
/** 相手の発言の種類。使える値の一覧は、content/situations.json が決める。 */
export const UserActId = slug("UserActId");
export type UserActId = z.infer<typeof UserActId>;
/** 親密の絵が出る状況の番号。content/situations.json の moments の id（＝その絵の番号）と同じ。 */
export const SituationId = slug("SituationId");
export type SituationId = z.infer<typeof SituationId>;
/** 利用者が持ち込んだ見た目の番号。実行時に発行する。 */
export const CustomLookId = uid("CustomLookId");
export type CustomLookId = z.infer<typeof CustomLookId>;
