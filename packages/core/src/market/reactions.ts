import { IsoTime, type Economy, type Event, type Recipe, type Resident, type Review } from "@aurora/contracts";
import { seededRandom } from "./random.ts";
import { HOUR_MS, JAPAN_OFFSET_MS } from "./time.ts";

const HALF_LIFE_MS = 6 * HOUR_MS;
const WINDOW_MS = 48 * HOUR_MS;
const FIRST_MINUTE_MS = 60_000;
const WINDOW_MASS = 1 - 2 ** (-WINDOW_MS / HALF_LIFE_MS);
const WALLET_FACTOR = { low: 0.65, mid: 0.85, high: 1 };

export interface MarketInput {
  review: Pick<Review, "scores" | "tags">;
  recipe: Pick<Recipe, "weight" | "venue">;
  residents: readonly Resident[];
  releasedAt: IsoTime;
  seed: number;
  firstWork: boolean;
  economy: Pick<Economy, "coins">;
}

type ResidentReaction = Extract<Event, { type: "market.reaction" }>;
type ReactionAddress = { at: IsoTime; residentId: Resident["id"] };
export type ScheduledReaction = ReactionAddress &
  ({ kind: Extract<ResidentReaction["kind"], "view" | "like"> } | { kind: "buy"; coins: number });

/** 指数分布を48時間に切り詰め、0〜48時間の経過ミリ秒にする。 */
function sampleDelay(draw: number): number {
  return Math.floor((-HALF_LIFE_MS * Math.log1p(-draw * WINDOW_MASS)) / Math.LN2);
}

function chooseDelay(releasedAtMs: number, activeHours: readonly number[], random: () => number): number {
  const delay = sampleDelay(random());
  const alternative = sampleDelay(random());
  const isActive = (elapsed: number) =>
    activeHours.includes(new Date(releasedAtMs + elapsed + JAPAN_OFFSET_MS).getUTCHours());

  // 6時間の前後の件数は保ち、同じ側に候補があるときだけ活動時間に寄せる。
  const sameHalf = delay < HALF_LIFE_MS === alternative < HALF_LIFE_MS;
  if (sameHalf && !isActive(delay) && isActive(alternative)) {
    return alternative;
  }
  return delay;
}

function tasteMatch(tags: ReadonlySet<string>, tastes: Resident["tastes"]): number {
  let match = 0;
  for (const tag of tags) {
    if (Object.hasOwn(tastes, tag)) match = Math.max(match, tastes[tag] ?? 0);
  }
  return match;
}

/** 各住民は「見る → 好き → 買う」の各反応を最大1回返す。 */
export function scheduleReactions(input: MarketInput): ScheduledReaction[] {
  if (input.residents.length === 0) return [];

  const releasedAtMs = Date.parse(IsoTime.parse(input.releasedAt));
  const range = input.economy.coins.marketRange[input.recipe.weight];
  if (range.min < 0 || range.max < range.min) throw new RangeError("街の売上の範囲が正しくありません。");

  const { scores } = input.review;
  const score = (scores.fun + scores.original + scores.finish + scores.clear + scores.moving) / 500;
  const totalCoins = range.min + Math.round((range.max - range.min) * score);
  const tags = new Set(input.review.tags);
  const random = seededRandom(input.seed);
  const residents = new Map(input.residents.map((resident) => [resident.id, resident]));

  const candidates = Array.from(residents.values(), (resident) => {
    const taste = tasteMatch(tags, resident.tastes);
    const venue = resident.venues.includes(input.recipe.venue) ? 1 : 0;
    // 段階ごとの抽選は、点や好みにかかわらず毎回同じ順で引く。
    const viewDraw = random();
    const likeDraw = random();
    const buyDraw = random();
    const view = viewDraw < 0.12 + 0.6 * score + 0.18 * taste + 0.1 * venue;
    const like = view && likeDraw < 0.1 + 0.55 * score + 0.25 * taste + 0.1 * venue;
    const buy = like && buyDraw < (0.04 + 0.42 * score + 0.2 * taste + 0.1 * venue) * WALLET_FACTOR[resident.wallet];
    const delay = chooseDelay(releasedAtMs, resident.activeHours, random);
    return {
      id: resident.id,
      affinity: taste + venue,
      delay: input.firstWork ? Math.max(FIRST_MINUTE_MS, delay) : delay,
      view,
      like,
      buy,
    };
  });

  const guarantee = input.firstWork || (totalCoins > 0 && !candidates.some(({ buy }) => buy));
  const featured = guarantee
    ? candidates.reduce((best, candidate) => (candidate.affinity > best.affinity ? candidate : best))
    : undefined;
  if (featured) {
    featured.view = featured.like = featured.buy = true;
    if (input.firstWork) featured.delay = 15_000;
  }

  candidates.sort((left, right) => left.delay - right.delay);
  const buyers = candidates.filter(({ buy }) => buy);
  // コインが少ない設定でも、最初の作品の購入は1件出す。
  const buyCount = Math.min(buyers.length, Math.max(totalCoins, input.firstWork ? 1 : 0));
  const purchases = new Map<Resident["id"], number>();
  if (buyCount > 0) {
    const share = Math.floor(totalCoins / buyCount);
    const remainder = totalCoins % buyCount;
    for (const [index, buyer] of buyers.slice(0, buyCount).entries()) {
      purchases.set(buyer.id, share + (index < remainder ? 1 : 0));
    }
  }

  const scheduled: ScheduledReaction[] = [];
  for (const candidate of candidates) {
    if (!candidate.view) continue;
    const first = input.firstWork && candidate === featured;
    const time = releasedAtMs + candidate.delay;
    const at = new Date(time).toISOString();
    const residentId = candidate.id;

    scheduled.push({ at, residentId, kind: "view" });
    if (candidate.like) {
      scheduled.push({ at: first ? new Date(time + 15_000).toISOString() : at, residentId, kind: "like" });
    }
    const coins = purchases.get(residentId);
    if (coins !== undefined) {
      scheduled.push({ at: first ? new Date(time + 30_000).toISOString() : at, residentId, kind: "buy", coins });
    }
  }
  return scheduled;
}
