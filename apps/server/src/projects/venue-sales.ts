import { IsoTime, VenueId, WorkId } from "@aurora/contracts";
import { japanDay, japanDayBounds, rankDailySales } from "@aurora/core";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";

const Sale = z.object({ workId: WorkId, venue: VenueId, at: IsoTime });

export async function venueSales(db: Queryable, venue: VenueId, day: IsoTime) {
  const { start, end } = japanDayBounds(day);
  const sales = z.array(Sale).parse(
    await db.query(
      `select w.id as "workId", w.view ->> 'venue' as venue, e.envelope ->> 'at' as at
        from events e join works w on e.envelope #>> '{event,workId}' = w.id::text and e.user_id = w.user_id
        where e.envelope #>> '{event,type}' = 'market.reaction' and e.envelope #>> '{event,kind}' = 'buy'
          and e.envelope #>> '{event,from}' = 'resident'
          and e.envelope ->> 'at' >= $1 and e.envelope ->> 'at' < $2
          and w.view ->> 'state' = 'released' and w.view ->> 'venue' = $3`,
      [start, end, venue],
    ),
  );
  return rankDailySales(sales, venue, japanDay(day));
}
