import type { Beat, BeatId, BeatTrigger, FrontId, IsoTime, PersonaRole } from "@aurora/contracts";
import { japanTime, matchesSituation, type Situation } from "../situations/index.ts";

export interface BeatVisit {
  spoken: number;
  lateNightSaid: boolean;
  closingSaid: boolean;
  startedSteps: readonly string[];
}

export interface BeatContext {
  front: FrontId;
  role: PersonaRole;
  trigger: BeatTrigger;
  situation: Situation;
  visit: BeatVisit;
  history: Readonly<Record<string, { lastAt?: IsoTime; count: number }>>;
  talking?: boolean;
  replying?: boolean;
  peak?: boolean;
  pending?: boolean;
  completedSupport?: boolean;
  nearby?: boolean;
  latestWorkFlopped?: boolean;
  sinceSlumpWorks?: number;
  stepKey?: string;
}

export function selectBeat(beats: readonly Beat[], context: BeatContext): Beat | undefined {
  const { front, role, situation, visit, history } = context;
  let trigger = context.trigger;
  if (trigger === "closing" && (!context.peak || context.pending || visit.closingSaid)) return undefined;
  if (
    trigger === "slump" &&
    (!context.latestWorkFlopped || !context.nearby || (context.sinceSlumpWorks ?? Infinity) < 5)
  ) {
    return undefined;
  }
  if (trigger === "thanks" && !context.completedSupport) return undefined;
  if (
    trigger === "step_started" &&
    (context.talking || !context.stepKey || visit.startedSteps.includes(context.stepKey))
  ) {
    return undefined;
  }

  const local = japanTime(situation.at);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  if ((minute >= 22 * 60 + 30 || minute < 5 * 60) && visit.spoken >= 3) {
    if (
      !visit.lateNightSaid &&
      beats.some((beat) => beat.front === front && beat.roles.includes(role) && beat.trigger === "late_night")
    ) {
      trigger = "late_night";
    } else if (!context.replying) {
      return undefined;
    } else {
      trigger = "idle_talk";
    }
  }

  const seenAt = (id: BeatId) => (history[id]?.lastAt ? Date.parse(history[id].lastAt) : -Infinity);
  return beats
    .filter(
      (beat) =>
        beat.front === front &&
        beat.roles.includes(role) &&
        beat.trigger === trigger &&
        (!beat.when || matchesSituation(beat.when, situation)) &&
        (history[beat.id]?.count ?? 0) < beat.maxPerDay &&
        Date.parse(situation.at) - seenAt(beat.id) >= beat.cooldownHours * 3_600_000,
    )
    .sort((a, b) => b.priority - a.priority || seenAt(a.id) - seenAt(b.id))[0];
}
