import type {
  Emotion,
  EmotionDef,
  Gesture,
  Intensity,
  Moment,
  Outfit,
  SituationsFile,
  Sprite,
  SpriteId,
} from "@aurora/contracts";
import { matchesSituation, type Situation } from "../situations/index.ts";

export interface SpriteContext {
  sprites: readonly Sprite[];
  emotions: readonly EmotionDef[];
  situations: SituationsFile;
  situation: Situation;
  outfit: Outfit;
  bondLevel: number;
  seen: readonly SpriteId[];
  recent: readonly SpriteId[];
  newInVisit: number;
  crisis?: boolean;
}

export interface SpriteChoice {
  emotion: Emotion;
  intensity: Intensity;
  gesture?: Gesture;
  moment?: SpriteId;
}

function ordinary(context: SpriteContext) {
  const sprites = context.sprites.filter((entry) => entry.group !== "close" && entry.minBond <= context.bondLevel);
  const withOutfit = sprites.filter((entry) => entry.outfit === context.outfit);
  return withOutfit.length > 0 ? withOutfit : sprites.filter((entry) => entry.outfit === "default");
}

export function momentCandidates(context: SpriteContext, ignoreUserAct = true): Moment[] {
  if (context.crisis) return [];
  const sprites = new Map(context.sprites.map((sprite) => [sprite.id, sprite]));
  const outfit = ordinary(context)[0]?.outfit ?? "default";
  return context.situations.moments
    .filter((moment) => {
      const sprite = sprites.get(moment.id);
      return (
        sprite?.group === "close" &&
        sprite.outfit === outfit &&
        moment.outfit === outfit &&
        context.bondLevel >= Math.max(moment.minBond, sprite.minBond) &&
        (context.seen.includes(moment.id) || context.newInVisit < context.situations.rules.maxNewPerVisit) &&
        matchesSituation(moment.when, context.situation, ignoreUserAct)
      );
    })
    .sort(
      (a, b) =>
        Number(context.seen.includes(a.id)) - Number(context.seen.includes(b.id)) ||
        b.tier - a.tier ||
        b.minBond - a.minBond,
    )
    .slice(0, ignoreUserAct ? context.situations.rules.candidatesShownToModel : undefined);
}

export function selectSprite(context: SpriteContext, choice: SpriteChoice) {
  if (choice.moment && momentCandidates(context, false).some(({ id }) => id === choice.moment)) {
    const sprite = context.sprites.find(({ id }) => id === choice.moment);
    if (sprite) return { sprite, firstSeen: !context.seen.includes(sprite.id) };
  }

  const family = new Map(context.emotions.map(({ id, family }) => [id, family]));
  const targetFamily = family.get(choice.emotion);
  const ordered = ordinary(context)
    .flatMap((sprite) => {
      let priority: number;
      if (sprite.emotion === choice.emotion && sprite.intensity === choice.intensity) {
        priority = choice.gesture && choice.gesture === sprite.gesture ? 0 : 1;
      } else if (sprite.emotion === choice.emotion) priority = 2;
      else if (targetFamily !== undefined && family.get(sprite.emotion) === targetFamily) priority = 3;
      else if (sprite.emotion === "neutral") priority = 4;
      else return [];
      return [{ sprite, priority }];
    })
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        Math.abs(a.sprite.intensity - choice.intensity) - Math.abs(b.sprite.intensity - choice.intensity) ||
        a.sprite.intensity - b.sprite.intensity,
    );
  const sprite =
    ordered.find((entry) => !context.recent.slice(-2).includes(entry.sprite.id))?.sprite ?? ordered[0]?.sprite;
  return sprite && { sprite, firstSeen: false };
}
