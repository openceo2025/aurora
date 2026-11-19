import type { Outfit, OutfitsFile, Sprite } from "@aurora/contracts";
import { matchesSituation, type Situation } from "../situations/index.ts";

export interface SceneOutfit {
  sceneKey: string;
  outfit: Outfit;
  lines: number;
  maxLines?: number;
}

export function selectOutfit(
  data: OutfitsFile,
  context: Situation,
  sprites: readonly Sprite[],
  sceneKey: string,
  previous?: SceneOutfit,
): { state: SceneOutfit; transition: boolean } {
  if (previous?.sceneKey === sceneKey) {
    if (previous.maxLines !== undefined && previous.lines >= previous.maxLines) {
      return { state: { sceneKey, outfit: data.default, lines: 0 }, transition: previous.outfit !== data.default };
    }
    return { state: previous, transition: false };
  }

  const rule = data.priority
    .flatMap((outfit) => data.rules.filter((entry) => entry.outfit === outfit))
    .find(
      (entry) =>
        entry.scene === context.scene &&
        matchesSituation(entry.when, context) &&
        sprites.some((sprite) => sprite.outfit === entry.outfit && sprite.group !== "close"),
    );
  const outfit = rule?.outfit ?? data.default;
  return {
    state: { sceneKey, outfit, lines: 0, maxLines: rule?.maxLines },
    transition: previous !== undefined && previous.outfit !== outfit,
  };
}
