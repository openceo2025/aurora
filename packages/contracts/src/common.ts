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

/** 登場人物の役。推し（支える）、秘書と社員（率いる）、相棒。 */
export const PersonaRole = z.enum(["oshi", "secretary", "staff", "companion"]);
export type PersonaRole = z.infer<typeof PersonaRole>;

/** 見た目と声の性別。一人称（{i}）と、声の選び方に使う。 */
export const Gender = z.enum(["female", "male"]);
export type Gender = z.infer<typeof Gender>;

/**
 * 感情の強さ。1（かすかに）、2（はっきり）、3（大きく）。
 * 感情の名前そのものは、値の一覧を content/emotions.json が決める（Emotion。ids.ts）。
 */
export const Intensity = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type Intensity = z.infer<typeof Intensity>;

/** 絵の組。base＝感情、work＝仕事のしぐさ、outfit＝服ちがい、close＝親密（関係が深まると出る）。 */
export const SpriteGroup = z.enum(["base", "work", "outfit", "close"]);
export type SpriteGroup = z.infer<typeof SpriteGroup>;

/** 服。default 以外は、短い場面にだけ使う（docs/director.md の9）。 */
export const Outfit = z.enum(["default", "formal", "sport", "off"]);
export type Outfit = z.infer<typeof Outfit>;

/** 見た目の絵柄。2次元、2.5次元、写実。 */
export const LookStyle = z.enum(["2d", "2_5d", "real"]);
export type LookStyle = z.infer<typeof LookStyle>;

/** 推しの得意分野。最初に使える力が決まる（docs/02-oshi.md の2）。 */
export const Field = z.enum(["song", "art", "story"]);
export type Field = z.infer<typeof Field>;

/** 得意分野ごとの、最初に使える力。 */
export const FIELD_PRIMITIVES: Readonly<Record<Field, readonly Primitive[]>> = {
  song: ["text", "music"],
  art: ["text", "image"],
  story: ["text", "code"],
};

/** 色。#rrggbb（小文字）。 */
export const HexColor = z.string().regex(/^#[0-9a-f]{6}$/);
export type HexColor = z.infer<typeof HexColor>;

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
