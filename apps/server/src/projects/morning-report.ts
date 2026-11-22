import { IsoTime, VenueId, WorkId, WorkView, type FrontId, type HomeId, type UserId } from "@aurora/contracts";
import { japanDay, japanDayBounds, rankDailySales } from "@aurora/core";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";

const dayMs = 86_400_000;
const numberOfEvents = z.number().int().nonnegative();
const DailyWork = z.object({
  view: WorkView,
  views: numberOfEvents,
  likes: numberOfEvents,
  buys: numberOfEvents,
  humanLikes: numberOfEvents,
  coins: numberOfEvents,
});
const Sale = z.object({ workId: WorkId, venue: VenueId, at: IsoTime });

export function dayBefore(at: string) {
  return IsoTime.parse(new Date(Date.parse(at) - dayMs).toISOString());
}

export async function morningReport(db: Queryable, homeId: HomeId, userId: UserId, front: FrontId, date: string) {
  const previousDay = dayBefore(date + "T00:00:00.000Z");
  const { start, end } = japanDayBounds(previousDay);
  const entries = z.array(DailyWork).parse(
    await db.query(
      `with daily as (
        select envelope #>> '{event,workId}' as work_id,
          count(*) filter (where envelope #>> '{event,from}' = 'resident' and envelope #>> '{event,kind}' = 'view')::int as views,
          count(*) filter (where envelope #>> '{event,from}' = 'resident' and envelope #>> '{event,kind}' = 'like')::int as likes,
          count(*) filter (where envelope #>> '{event,from}' = 'resident' and envelope #>> '{event,kind}' = 'buy')::int as buys,
          count(*) filter (where envelope #>> '{event,from}' = 'human' and envelope #>> '{event,kind}' = 'like')::int as "humanLikes",
          coalesce(sum((envelope #>> '{event,coins}')::int), 0)::int as coins
        from events where user_id = $1 and envelope ->> 'homeId' = $2::uuid::text
          and envelope #>> '{event,type}' = 'market.reaction'
          and envelope ->> 'at' >= $3 and envelope ->> 'at' < $4 group by work_id
      )
      select w.view, coalesce(d.views,0) as views, coalesce(d.likes,0) as likes, coalesce(d.buys,0) as buys,
        coalesce(d."humanLikes",0) as "humanLikes", coalesce(d.coins,0) as coins
      from works w left join daily d on d.work_id = w.id::text
      where w.user_id = $1 and w.home_id = $2::uuid and w.view ->> 'state' = 'released'
        and w.view ->> 'releasedAt' < $4 and (w.view ->> 'releasedAt' >= $3 or d.work_id is not null)
      order by w.view ->> 'releasedAt' desc, w.id desc`,
      [userId, homeId, start, end],
    ),
  );
  if (!entries.length) return null;

  const { view: work, buys } = entries[0]!;
  let rank: number | undefined;
  if (work.venue && buys > 0) {
    const sales = z.array(Sale).parse(
      await db.query(
        `select w.id as "workId", w.view ->> 'venue' as venue, e.envelope ->> 'at' as at
          from events e join works w on e.envelope #>> '{event,workId}' = w.id::text
          where e.envelope #>> '{event,type}' = 'market.reaction' and e.envelope #>> '{event,kind}' = 'buy'
            and e.envelope #>> '{event,from}' = 'resident'
            and e.envelope ->> 'at' >= $1 and e.envelope ->> 'at' < $2
            and w.view ->> 'state' = 'released' and w.view ->> 'venue' = $3`,
        [start, end, work.venue],
      ),
    );
    const index = rankDailySales(sales, work.venue, japanDay(previousDay)).findIndex(
      ({ workId }) => workId === work.id,
    );
    if (index >= 0) rank = index + 1;
  }
  const total = entries.reduce(
    (sum, entry) => ({
      views: sum.views + entry.views,
      likes: sum.likes + entry.likes,
      buys: sum.buys + entry.buys,
      humanLikes: sum.humanLikes + entry.humanLikes,
      coins: sum.coins + entry.coins,
    }),
    { views: 0, likes: 0, buys: 0, humanLikes: 0, coins: 0 },
  );
  const title = entries.length === 1 ? `「${work.title}」` : `${entries.length}作品（「${work.title}」など）`;
  const opening =
    front === "ceo"
      ? `おはようございます。昨日の${title}の結果をお伝えします。`
      : `おはよう。昨日の${title}、どう届いたか見てみよう。`;
  const numbers = `AI住民から閲覧${total.views}件、拍手${total.likes}件、購入${total.buys}件。利用者からの拍手は${total.humanLikes}件、売上は${total.coins}コインでした。`;
  const hint = work.review?.hint;
  const proposal = hint
    ? `「${work.title}」への評に、次のヒントが届いています。「${hint}」`
    : front === "ceo"
      ? "次はお客さんにどんな体験を届けたいか、そこから企画を決めましょう。"
      : "次のお話は、昨日と少し違う場所から始めてみようか。";
  return {
    id: "morning",
    date,
    title: "昨日の結果",
    lines: [
      { text: opening, emotion: "smile" },
      { text: numbers, emotion: total.buys > 0 ? "proud" : "neutral" },
      ...(rank === undefined
        ? []
        : [
            {
              text: `「${work.title}」は、昨日の${work.venue === "bookstore" ? "書店" : "ゲームセンター"}で${rank}位でした。`,
              emotion: "proud",
            },
          ]),
      { text: proposal, emotion: "thinking" },
    ],
  };
}
