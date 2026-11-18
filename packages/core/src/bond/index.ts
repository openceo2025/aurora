import type { BondFile, IsoTime, Meter, WorkId } from "@aurora/contracts";
import { japanTime } from "../situations/index.ts";

export interface BondState {
  points: number;
  day?: string;
  earned: Readonly<Record<string, number>>;
  viewed: readonly WorkId[];
}

export type BondInput = { source: "view_work"; workId: WorkId } | { source: string; workId?: never };

export function bondDay(at: IsoTime, dayStartHourJst: number) {
  return new Date(japanTime(at).getTime() - dayStartHourJst * 3_600_000).toISOString().slice(0, 10);
}

export function bondMeter(file: BondFile, points: number): Meter {
  return { points, level: file.levels.filter((threshold) => points >= threshold).length };
}

export function awardBond(file: BondFile, state: BondState, input: BondInput, at: IsoTime) {
  const before = bondMeter(file, state.points);
  const rule = file.sources.find(({ id }) => id === input.source);
  if (!rule || (input.source === "view_work" && (!input.workId || state.viewed.includes(input.workId)))) {
    return { state, meter: before, levelChanged: false, reachedTen: false };
  }

  const day = bondDay(at, file.dayStartHourJst);
  const earned = day === state.day ? state.earned : {};
  const used = earned[rule.id] ?? 0;
  const increase = rule.dailyCap === null ? rule.points : Math.max(0, Math.min(rule.points, rule.dailyCap - used));
  const points = state.points + increase;
  const meter = bondMeter(file, points);
  return {
    state: {
      points,
      day,
      earned: { ...earned, [rule.id]: used + increase },
      viewed: input.workId ? [...state.viewed, input.workId] : state.viewed,
    },
    meter,
    levelChanged: meter.level > before.level,
    reachedTen: before.level < 10 && meter.level === 10,
  };
}
