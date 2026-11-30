import { LaunchLookId, LookId, SpriteId } from "@aurora/contracts";
import type { StageActor } from "../stage/assets.ts";
import { demoActors } from "../stage/placeholder-art.ts";

export const launchCast = LaunchLookId.options.map((id, index) => ({
  id,
  label: id.toUpperCase(),
  agentId: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
}));
export type LaunchCharacter = (typeof launchCast)[number];
const secretaryKey = "aurora.lab.secretary";

export function findLaunchCharacter(id: string | null) {
  return launchCast.find((character) => character.id === id);
}

export function readSecretary(storage: Pick<Storage, "getItem">) {
  return findLaunchCharacter(storage.getItem(secretaryKey));
}

export function saveSecretary(storage: Pick<Storage, "setItem">, character: LaunchCharacter) {
  storage.setItem(secretaryKey, character.id);
}

export function islandPortrait(lookId: string, sprite = "neutral_2") {
  if (lookId === "h14") return "/world/kai-portrait.webp";
  if (lookId === "g12") return "/world/mio-portrait.webp";
  return `/assets/looks/${encodeURIComponent(lookId)}/${encodeURIComponent(sprite)}@1024.webp`;
}

export function launchPortrait(character: LaunchCharacter) {
  return islandPortrait(character.id);
}

export async function loadLaunchActor(character: LaunchCharacter, signal: AbortSignal): Promise<StageActor> {
  signal.throwIfAborted();
  const manifest = { defaultSprite: "neutral_2", sprites: { neutral_2: { "1024": launchPortrait(character) } } };
  return {
    id: character.agentId,
    name: character.label,
    manifest,
    blink: false,
    look: {
      id: LookId.parse(character.id),
      themeColor: (demoActors.find((actor) => actor.id === character.agentId) ?? demoActors[0]!).look.themeColor,
      sprites: Object.keys(manifest.sprites).map((id) => SpriteId.parse(id)),
    },
  };
}
