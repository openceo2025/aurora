import type { Resident } from "@aurora/contracts";
import { seededRandom } from "./random.ts";
import type { ScheduledReaction } from "./reactions.ts";

/** 「好き」を付けた人から、口調ごとに1人ずつ順番に選ぶ。 */
export function selectCommenters(
  reactions: readonly ScheduledReaction[],
  residents: readonly Resident[],
  seed: number,
): Resident[] {
  const liked = new Set(reactions.filter(({ kind }) => kind === "like").map(({ residentId }) => residentId));
  const candidates = residents.filter(({ id }) => liked.delete(id));
  const random = seededRandom(seed);
  const count = Math.min(candidates.length, 8 + Math.floor(random() * 8));

  const shuffled = candidates.map((resident) => ({ resident, draw: random() })).sort((a, b) => a.draw - b.draw);
  const byVoice = new Map<string, Resident[]>();
  for (const { resident } of shuffled) {
    const group = byVoice.get(resident.voice);
    if (group) group.push(resident);
    else byVoice.set(resident.voice, [resident]);
  }

  const selected: Resident[] = [];
  while (selected.length < count) {
    for (const [voice, group] of byVoice) {
      const resident = group.pop();
      if (resident) selected.push(resident);
      if (group.length === 0) byVoice.delete(voice);
      if (selected.length === count) return selected;
    }
  }
  return selected;
}
