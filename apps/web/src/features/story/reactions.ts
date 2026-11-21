import { Event, type WorkId } from "@aurora/contracts";
import { z } from "zod";
import type { StageReaction } from "../../stage/director.ts";

const reactions = z.array(Event).max(50);

export async function readStoryReactions(workId: WorkId, signal: AbortSignal) {
  const response = await fetch(`/api/works/${workId}/reactions`, { signal, cache: "no-store" });
  if (!response.ok) throw Error("反応を読み込めませんでした。");
  return reactions
    .parse(await response.json())
    .filter((event) => event.type === "market.reaction")
    .filter((reaction) => reaction.workId === workId);
}

export function mergeStoryReactions(history: readonly StageReaction[], live: readonly StageReaction[]) {
  const result = new Map<string, StageReaction>();
  for (const reaction of [...history, ...live]) {
    const key = JSON.stringify([reaction.workId, reaction.residentId, reaction.from, reaction.kind, reaction.name]);
    result.set(key, reaction);
  }
  return [...result.values()].slice(-50);
}
