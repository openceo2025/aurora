import { Resident, VenueId, WorkId } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import {
  rankDailySales,
  scheduleReactions,
  selectCommenters,
  type MarketInput,
  type ScheduledReaction,
} from "./index.ts";

const venue = VenueId.parse("story_hall");
const otherVenue = VenueId.parse("work_hall");
const hour = 3_600_000;
const releasedAt = "2026-11-17T15:00:00.000Z";
const residents = Array.from({ length: 200 }, (_, index) =>
  Resident.parse({
    id: `resident_${index}`,
    name: `住民${index}`,
    age: 20 + (index % 50),
    voice: `口調${index % 12}`,
    tastes: { story: (index % 5) / 4, surprise: 0.5 },
    venues: [index % 2 === 0 ? venue : otherVenue],
    activeHours: [8, 12, 19, 20],
    wallet: "mid",
  }),
);
const economy = {
  coins: {
    dailyVisit: 20,
    plazaSharePermille: 700,
    marketRange: {
      small: { min: 80, max: 200 },
      medium: { min: 150, max: 500 },
      large: { min: 300, max: 1200 },
    },
  },
};

function input(score: number, overrides: Partial<MarketInput> = {}): MarketInput {
  return {
    review: {
      scores: { fun: score, original: score, finish: score, clear: score, moving: score },
      tags: ["story", "surprise"],
    },
    recipe: { venue, weight: "small" },
    residents,
    releasedAt,
    seed: 42,
    firstWork: false,
    economy,
    ...overrides,
  };
}

function totalCoins(reactions: readonly ScheduledReaction[]) {
  return reactions.reduce((sum, reaction) => sum + (reaction.kind === "buy" ? reaction.coins : 0), 0);
}

function elapsed(reaction: ScheduledReaction) {
  return Date.parse(reaction.at) - Date.parse(releasedAt);
}

describe("街の反応の予定", () => {
  it("同じ入力なら、同じ住民と反応が時刻順に並ぶ", () => {
    const request = input(80);
    const reactions = scheduleReactions(request);
    expect(reactions).toEqual(scheduleReactions(request));
    expect(reactions).not.toEqual(scheduleReactions({ ...request, seed: 43 }));
    expect(reactions.map(({ at }) => at)).toEqual(reactions.map(({ at }) => at).sort());
    expect(reactions.every((reaction) => elapsed(reaction) >= 0 && elapsed(reaction) < 48 * hour)).toBe(true);

    const stages = new Map<Resident["id"], string>();
    for (const { residentId, kind } of reactions) {
      expect(stages.get(residentId)).toBe({ view: undefined, like: "view", buy: "like" }[kind]);
      stages.set(residentId, kind);
    }
  });

  it("100通りの種で、点が上がると全種類の反応と売上が増える", () => {
    const measure = (score: number) => {
      const counts = { view: 0, like: 0, buy: 0, coins: 0 };
      for (let seed = 0; seed < 100; seed++) {
        for (const reaction of scheduleReactions(input(score, { seed }))) {
          counts[reaction.kind]++;
          if (reaction.kind === "buy") counts.coins += reaction.coins;
        }
      }
      return counts;
    };

    const low = measure(10);
    const middle = measure(50);
    const high = measure(90);
    for (const key of ["view", "like", "buy", "coins"] as const) {
      expect(middle[key]).toBeGreaterThan(low[key]);
      expect(high[key]).toBeGreaterThan(middle[key]);
    }
  });

  it("品目ごとの範囲内で、5軸の平均に対応する整数のコインを全額配る", () => {
    for (const weight of ["small", "medium", "large"] as const) {
      const { min, max } = economy.coins.marketRange[weight];
      for (const score of [0, 20, 100]) {
        for (let seed = 0; seed < 25; seed++) {
          const reactions = scheduleReactions(input(score, { seed, recipe: { weight, venue } }));
          expect(totalCoins(reactions)).toBe(min + Math.round(((max - min) * score) / 100));
          expect(reactions.every((reaction) => reaction.kind !== "buy" || Number.isSafeInteger(reaction.coins))).toBe(
            true,
          );
        }
      }
    }
    const request = input(0);
    request.review.scores.moving = 100;
    expect(totalCoins(scheduleReactions(request))).toBe(104);
  });

  it("好みの札と会場が合うと反応が増える", () => {
    const count = (tags: string[], venues: VenueId[]) =>
      Array.from({ length: 32 }, (_, seed) => {
        const request = input(50, { seed, residents: residents.map((resident) => ({ ...resident, venues })) });
        request.review.tags = tags;
        return scheduleReactions(request).length;
      }).reduce((sum, count) => sum + count, 0);
    const unmatched = count(["unknown"], [otherVenue]);
    expect(count(["story"], [otherVenue])).toBeGreaterThan(unmatched);
    expect(count(["unknown"], [venue])).toBeGreaterThan(unmatched);
  });

  it("最初の6時間に半分前後が集まり、日本時間の活動時間に寄る", () => {
    const sample = (activeHours: number[]) =>
      Array.from({ length: 64 }, (_, seed) =>
        scheduleReactions(input(70, { seed, residents: residents.map((resident) => ({ ...resident, activeHours })) })),
      ).flat();
    const anyHour = sample(Array.from({ length: 24 }, (_, index) => index));
    const preferred = sample([3, 9]);
    const sixHourShare = preferred.filter((reaction) => elapsed(reaction) < 6 * hour).length / preferred.length;
    const duringActiveHours = (reactions: ScheduledReaction[]) =>
      reactions.filter((reaction) => [3, 9].includes(Math.floor(elapsed(reaction) / hour) % 24)).length;
    expect(sixHourShare).toBeGreaterThan(0.47);
    expect(sixHourShare).toBeLessThan(0.53);
    expect(preferred).toHaveLength(anyHour.length);
    expect(duringActiveHours(preferred)).toBeGreaterThan(duringActiveHours(anyHour) * 1.2);
  });

  it("初作品の最初の3件は、同じ住民の見る・好き・買うで、1分以内に届く", () => {
    for (let seed = 0; seed < 30; seed++) {
      const reactions = scheduleReactions(input(0, { seed, firstWork: true }));
      const first = reactions.slice(0, 3);
      expect(first.map(({ kind }) => kind)).toEqual(["view", "like", "buy"]);
      expect(new Set(first.map(({ residentId }) => residentId)).size).toBe(1);
      expect(first.map(elapsed)).toEqual([15_000, 30_000, 45_000]);
      expect(totalCoins(reactions)).toBe(80);
    }
  });

  it("住民のいない街は空で、1人・好みの一致なし・0点でも売上を配れる", () => {
    expect(scheduleReactions(input(0, { residents: [], firstWork: true }))).toEqual([]);
    const resident = Resident.parse({
      id: "only",
      name: "住民",
      age: 18,
      voice: "短い",
      tastes: {},
      venues: [otherVenue],
      activeHours: [0],
      wallet: "low",
    });
    const reactions = scheduleReactions(input(0, { residents: [resident, resident] }));
    expect(reactions.map(({ kind }) => kind)).toEqual(["view", "like", "buy"]);
    expect(totalCoins(reactions)).toBe(80);
  });

  it("売上の設定が少額でも、初作品の先頭の購入に配分する", () => {
    const request = input(100, {
      firstWork: true,
      economy: {
        coins: { ...economy.coins, marketRange: { ...economy.coins.marketRange, small: { min: 0, max: 1 } } },
      },
    });
    const reactions = scheduleReactions(request);
    expect(reactions.filter(({ kind }) => kind === "buy")).toEqual([reactions[2]]);
    expect(reactions[2]).toMatchObject({ kind: "buy", coins: 1 });
  });

  it("住民200人・作品1つの計算の95パーセンタイルが10ミリ秒以内", () => {
    const request = input(75);
    for (let seed = 0; seed < 20; seed++) scheduleReactions({ ...request, seed });
    const timings = Array.from({ length: 100 }, (_, seed) => {
      const start = Date.now();
      scheduleReactions({ ...request, seed });
      return Date.now() - start;
    }).sort((a, b) => a - b);
    expect(timings[94]).toBeLessThanOrEqual(10);
  });
});

describe("感想を書く住民", () => {
  const likes = residents
    .slice(0, 80)
    .map(({ id }): ScheduledReaction => ({ at: releasedAt, residentId: id, kind: "like" }));

  it("好きの反応から8〜15人を選び、同じ口調を繰り返す前に異なる口調を選ぶ", () => {
    const liked = new Set(likes.map(({ residentId }) => residentId));
    for (let seed = 0; seed < 30; seed++) {
      const commenters = selectCommenters(likes, residents, seed);
      expect(commenters.length).toBeGreaterThanOrEqual(8);
      expect(commenters.length).toBeLessThanOrEqual(15);
      expect(commenters.every(({ id }) => liked.has(id))).toBe(true);
      expect(new Set(commenters.map(({ id }) => id)).size).toBe(commenters.length);
      expect(new Set(commenters.slice(0, 12).map(({ voice }) => voice)).size).toBe(Math.min(12, commenters.length));
      expect(selectCommenters(likes, residents, seed)).toEqual(commenters);
    }
  });

  it("好きが8人未満なら、その全員だけを選ぶ", () => {
    const reactions = likes.slice(0, 3);
    expect(selectCommenters(reactions, residents, 42)).toHaveLength(3);
    expect(selectCommenters([], residents, 42)).toEqual([]);
  });
});

describe("会場ごとの日別順位", () => {
  it("日本時間の日付の境界で集計し、購入数順、同数なら作品ID順で並べる", () => {
    const work = (index: number) => WorkId.parse(`00000000-0000-4000-8000-00000000000${index}`);
    const pre = "2026-11-17T14:59:59.999Z";
    const end = "2026-11-18T14:59:59.999Z";
    const next = "2026-11-18T15:00:00.000Z";
    const sales = [
      { workId: work(3), venue, at: pre },
      { workId: work(3), venue, at: releasedAt },
      { workId: work(2), venue, at: releasedAt },
      { workId: work(1), venue, at: releasedAt },
      { workId: work(3), venue, at: end },
      { workId: work(1), venue, at: next },
      { workId: work(2), venue: otherVenue, at: releasedAt },
    ];
    expect(rankDailySales(sales, venue, "2026-11-18")).toEqual([
      { workId: work(3), buys: 2 },
      { workId: work(1), buys: 1 },
      { workId: work(2), buys: 1 },
    ]);
    expect(rankDailySales(sales, otherVenue, "2026-11-18")).toEqual([{ workId: work(2), buys: 1 }]);
    expect(rankDailySales(sales, venue, "2026-11-19")).toEqual([{ workId: work(1), buys: 1 }]);
    expect(rankDailySales(sales, venue, "2026-11-20")).toEqual([]);
  });
});
