import type { IsoTime, Review, SceneKind, SituationEvent, UserActId, When } from "@aurora/contracts";

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

export interface Situation {
  at: IsoTime;
  agentKey: string;
  userAct?: UserActId;
  chatStreak?: number;
  teaseCountInVisit?: number;
  idleSeconds?: number;
  visitGapDays?: number;
  daysSinceMet?: number;
  worksTogether?: number;
  scene?: SceneKind;
  agentWorking?: boolean;
  hasNews?: boolean;
  answeredOwnInProject?: boolean;
  reviewAverage?: number;
  latestWorkIsHit?: boolean;
  flopStreak?: number;
  hoursSincePlazaCheerOther?: number;
  recipeWeight?: When["recipeWeight"];
  events?: readonly SituationEvent[];
}

export function japanTime(at: IsoTime) {
  return new Date(Date.parse(at) + 9 * hourMs);
}

function seed(id: string): number {
  let value = 0;
  for (const char of id) value = (Math.imul(value, 31) + (char.codePointAt(0) ?? 0)) >>> 0;
  return value;
}

export function matchesSituation(when: When, context: Situation, ignoreUserAct = false): boolean {
  const local = japanTime(context.at);
  const hour = local.getUTCHours();
  if (when.hourFrom !== undefined && when.hourTo !== undefined) {
    const from = when.hourFrom;
    const to = when.hourTo;
    if (!(from <= to ? hour >= from && hour < to : hour >= from || hour < to)) return false;
  }
  if (when.everyNthDay !== undefined) {
    const day = Math.floor(local.getTime() / dayMs);
    if ((day + seed(context.agentKey)) % when.everyNthDay !== 0) return false;
  }

  const weekday = local.getUTCDay();
  const pairs = [
    [when.chatStreak, context.chatStreak],
    [when.teaseCountInVisit, context.teaseCountInVisit],
    [when.idleSeconds, context.idleSeconds],
    [when.visitGapDays, context.visitGapDays],
    [when.daysSinceMetAtLeast, context.daysSinceMet],
    [when.worksTogetherAtLeast, context.worksTogether],
    [when.reviewAvgAtLeast, context.reviewAverage],
    [when.flopStreak, context.flopStreak],
  ];
  if (pairs.some(([required, value]) => required !== undefined && (value === undefined || value < required)))
    return false;

  const matching = [
    [when.weekend, weekday === 0 || weekday === 6],
    [when.scene, context.scene],
    [when.agentWorking, context.agentWorking],
    [when.hasNews, context.hasNews],
    [when.answeredOwnInProject, context.answeredOwnInProject],
    [when.latestWorkIsHit, context.latestWorkIsHit],
    [when.recipeWeight, context.recipeWeight],
  ];
  if (matching.some(([required, value]) => required !== undefined && required !== value)) return false;
  if (
    !ignoreUserAct &&
    when.userAct !== undefined &&
    !(Array.isArray(when.userAct) ? when.userAct : [when.userAct]).some((act) => act === context.userAct)
  )
    return false;
  if (when.event !== undefined && !context.events?.includes(when.event)) return false;
  if (
    when.plazaCheerOtherWithinHours !== undefined &&
    (context.hoursSincePlazaCheerOther === undefined ||
      context.hoursSincePlazaCheerOther < 0 ||
      context.hoursSincePlazaCheerOther > when.plazaCheerOtherWithinHours)
  )
    return false;
  return true;
}

export function evaluatePublication(scores: Review["scores"], sales48h: number, previousSales: readonly number[]) {
  const average = Object.values(scores).reduce((sum, score) => sum + score, 0) / 5;
  // 今の作品を含めて3作品になるまでは、街での相対評価を使わない。
  if (previousSales.length < 2) return { average, hit: average >= 80, flop: false };
  const values = previousSales.slice(0, 10).sort((a, b) => a - b);
  const midpoint = Math.floor(values.length / 2);
  const upper = values[midpoint] ?? 0;
  const median = values.length % 2 === 0 ? ((values[midpoint - 1] ?? 0) + upper) / 2 : upper;
  return { average, hit: average >= 75 && sales48h >= 2 * median, flop: average < 55 && sales48h < median };
}
