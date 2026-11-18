import { IsoTime, type VenueId, type WorkId } from "@aurora/contracts";
import { HOUR_MS, JAPAN_OFFSET_MS } from "./time.ts";

export interface MarketSale {
  workId: WorkId;
  venue: VenueId;
  at: IsoTime;
}

/** 確定した購入を日本時間の日付（YYYY-MM-DD）で集計する。同数なら作品IDの昇順。 */
export function rankDailySales(
  sales: readonly MarketSale[],
  venue: VenueId,
  japanDay: string,
): { workId: WorkId; buys: number }[] {
  const start = Date.parse(IsoTime.parse(`${japanDay}T00:00:00.000Z`)) - JAPAN_OFFSET_MS;
  const end = start + 24 * HOUR_MS;
  const totals = new Map<WorkId, number>();
  for (const sale of sales) {
    if (sale.venue !== venue) continue;
    const at = Date.parse(sale.at);
    if (at >= start && at < end) totals.set(sale.workId, (totals.get(sale.workId) ?? 0) + 1);
  }
  return Array.from(totals, ([workId, buys]) => ({ workId, buys })).sort(
    (left, right) => right.buys - left.buys || (left.workId < right.workId ? -1 : 1),
  );
}
