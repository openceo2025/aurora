// 感情の一覧と、絵の目録（1人あたり150枚）。docs/07-architecture.md の12、docs/10-art-brief.md の1。
// 感情の一覧は content/emotions.json、絵の目録は content/sprites.json にある。
// 台詞ごとに、AIモデルが「感情・強さ（・しぐさ）」を返し、サーバーが、その人物が持っている絵から1枚を選ぶ（docs/director.md の8）。
import { z } from "zod";
import { Intensity, Outfit, SpriteGroup } from "./common.ts";
import { Emotion, Gesture, SituationId, SpriteId } from "./ids.ts";

/** 感情の定義。family は、合う絵がないときに、同じ仲間の絵で代えるための分け方。 */
export const EmotionDef = z.object({
  id: Emotion,
  family: z.string().min(1),
  /** 日本語の呼び名。AIモデルへの指示と、文書に出る。 */
  label: z.string().min(1),
});
export type EmotionDef = z.infer<typeof EmotionDef>;

/** content/emotions.json の形。 */
export const EmotionsFile = z
  .object({
    note: z.string().optional(),
    /** 仲間の名前 → 呼び名。 */
    families: z.record(z.string(), z.string()),
    emotions: z.array(EmotionDef).min(1),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.emotions.forEach((emotion, index) => {
      if (seen.has(emotion.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["emotions", index, "id"],
          message: `感情の番号が重なっています：${emotion.id}`,
        });
      }
      seen.add(emotion.id);
      if (!(emotion.family in file.families)) {
        ctx.addIssue({
          code: "custom",
          path: ["emotions", index, "family"],
          message: `仲間の一覧にありません：${emotion.family}`,
        });
      }
    });
  });
export type EmotionsFile = z.infer<typeof EmotionsFile>;

/**
 * 絵1枚の定義（目録の1行）。
 * 絵そのものは、見た目ごとに assets/looks/<見た目の番号>/<絵の番号>.webp にある。
 * 人物の見た目、絵柄、背景は、ここに書かない（描くときの共通の文が付く）。
 */
export const Sprite = z
  .object({
    id: SpriteId,
    group: SpriteGroup,
    emotion: Emotion,
    intensity: Intensity,
    /** しぐさ。感情と別に、手や頭の動きで絵を選ぶとき。 */
    gesture: Gesture.optional(),
    outfit: Outfit.default("default"),
    /** この絆の段（1〜10）に着くまで出ない。base、work、outfit は 0。 */
    minBond: z.number().int().min(0).max(10).default(0),
    /** 親密（close）の絵が出る状況。content/situations.json の moments の id と同じ。 */
    situation: SituationId.optional(),
    /** 日本語の一言。図鑑に出る。 */
    description: z.string().min(1),
    /** 描くときの指示文（英語）。表情としぐさだけを書く。 */
    prompt: z.string().min(1),
  })
  .superRefine((sprite, ctx) => {
    if (sprite.group === "close" && sprite.situation === undefined) {
      ctx.addIssue({ code: "custom", path: ["situation"], message: "親密（close）の絵には、状況が要ります" });
    }
    if (sprite.group !== "close" && sprite.minBond !== 0) {
      ctx.addIssue({ code: "custom", path: ["minBond"], message: "親密（close）以外の絵は、絆の下限を 0 にします" });
    }
  });
export type Sprite = z.infer<typeof Sprite>;

/** content/sprites.json の形。感情の一覧は、別のファイル（emotions.json）にある。 */
export const SpritesFile = z.object({
  note: z.string().optional(),
  sprites: z.array(Sprite).min(1),
});
export type SpritesFile = z.infer<typeof SpritesFile>;

/**
 * 感情の一覧と絵の一覧を合わせたもの（読み込んだあとの形）。
 * 番号の重複なし、絵の感情は一覧にあるものだけ、を検査する。
 */
export const SpriteCatalogue = z
  .object({
    emotions: z.array(EmotionDef).min(1),
    sprites: z.array(Sprite).min(1),
  })
  .superRefine((catalogue, ctx) => {
    const known = new Set<string>();
    catalogue.emotions.forEach((emotion, index) => {
      if (known.has(emotion.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["emotions", index, "id"],
          message: `感情の番号が重なっています：${emotion.id}`,
        });
      }
      known.add(emotion.id);
    });
    const seen = new Set<string>();
    catalogue.sprites.forEach((sprite, index) => {
      if (seen.has(sprite.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["sprites", index, "id"],
          message: `絵の番号が重なっています：${sprite.id}`,
        });
      }
      seen.add(sprite.id);
      if (!known.has(sprite.emotion)) {
        ctx.addIssue({
          code: "custom",
          path: ["sprites", index, "emotion"],
          message: `感情の一覧にありません：${sprite.emotion}`,
        });
      }
    });
  });
export type SpriteCatalogue = z.infer<typeof SpriteCatalogue>;
