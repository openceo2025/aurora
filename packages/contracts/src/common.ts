import { z } from "zod";

/** 入口。支える（oshi）と、率いる（ceo）。 */
export const FrontId = z.enum(["oshi", "ceo"]);
export type FrontId = z.infer<typeof FrontId>;

/** 6つの力。docs/05-catalogue.md の2。 */
export const Primitive = z.enum(["text", "code", "image", "music", "voice", "video"]);
export type Primitive = z.infer<typeof Primitive>;

/** 力の段。 */
export const Quality = z.enum(["standard", "high"]);
export type Quality = z.infer<typeof Quality>;

/** UTC の ISO 8601。見せるときだけ日本時間にする。 */
export const IsoTime = z.iso.datetime();
export type IsoTime = z.infer<typeof IsoTime>;

/** エネルギー。1/1000E を最小単位にした整数。負は引き落とし。 */
export const MilliEnergy = z.number().int();
export type MilliEnergy = z.infer<typeof MilliEnergy>;

/** コイン。整数。 */
export const Coins = z.number().int();
export type Coins = z.infer<typeof Coins>;

/** 原価。1/1,000,000 米ドルを最小単位にした整数。 */
export const MicroUsd = z.number().int().nonnegative();
export type MicroUsd = z.infer<typeof MicroUsd>;

/** 円。整数。 */
export const Yen = z.number().int().nonnegative();
export type Yen = z.infer<typeof Yen>;

/** 立ち絵と顔絵の表情。docs/10-art-brief.md の3と対応する。 */
export const Expression = z.enum([
  "neutral",
  "smile",
  "shy",
  "thinking",
  "surprised",
  "troubled",
  "serious",
  "down",
  "proud",
]);
export type Expression = z.infer<typeof Expression>;

/**
 * つくり手がいま実際にしていること。画面の動きはここから作る。
 * 対応表は docs/03-ceo.md の4。ここにない動きを画面で足さない。
 */
export const Activity = z.enum([
  "idle",
  "talking",
  "thinking",
  "writing",
  "coding",
  "drawing",
  "composing",
  "recording",
  "editing",
  "meeting",
  "reviewing",
  "waiting",
  "celebrating",
  "troubled",
  "resting",
]);
export type Activity = z.infer<typeof Activity>;

/** 作品の見せ方。 */
export const ViewerKind = z.enum([
  "page",
  "reader",
  "book",
  "image",
  "image_set",
  "player",
  "video",
  "document",
  "code",
]);
export type ViewerKind = z.infer<typeof ViewerKind>;

/** 作品の部品。置き場の中の1ファイル。 */
export const ArtifactKind = z.enum(["text", "image", "audio", "video", "html", "code", "json"]);
export type ArtifactKind = z.infer<typeof ArtifactKind>;

/** 割合。0 から 1。 */
export const Ratio = z.number().min(0).max(1);
export type Ratio = z.infer<typeof Ratio>;
