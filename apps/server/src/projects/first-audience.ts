import type { FrontId, HomeId, UserId } from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";

const Audience = z.object({
  title: z.string(),
  source: z.enum(["resident", "human"]),
  coins: z.number().int().nonnegative(),
});

export async function firstAudience(db: Queryable, homeId: HomeId, userId: UserId, front: FrontId) {
  const [row] = await db.query(
    `select w.view ->> 'title' as title, e.envelope #>> '{event,from}' as source,
       coalesce((e.envelope #>> '{event,coins}')::int, 0) as coins
     from events e join works w on e.envelope #>> '{event,workId}' = w.id::text
     where e.user_id = $1 and w.user_id = $1 and w.home_id = $2
       and e.envelope ->> 'homeId' = $2::uuid::text
       and w.view ->> 'state' = 'released' and e.envelope #>> '{event,type}' = 'market.reaction'
       and e.envelope #>> '{event,kind}' = $3
       and ($3::text <> 'buy' or e.envelope #>> '{event,from}' = 'resident')
     order by e.seq limit 1`,
    [userId, homeId, front === "ceo" ? "buy" : "like"],
  );
  if (!row) return null;
  const { title, source, coins } = Audience.parse(row);
  const lines =
    front === "ceo"
      ? [
          { text: `「${title}」が、AI住民に初めて購入されました。`, emotion: "proud" },
          {
            text:
              coins > 0
                ? `この最初の一件で${coins}コイン入りました。事務所の仕事が街に届きましたね。`
                : "事務所の仕事が街に届きましたね。",
            emotion: "smile",
          },
        ]
      : [
          {
            text: `「${title}」に、${source === "human" ? "街の利用者" : "AI住民"}から初めて拍手が届いたよ。`,
            emotion: "joy",
          },
          { text: "あの言葉から始めたお話を、誰かが見つけてくれたんだね。うれしいな。", emotion: "shy" },
        ];
  return { id: "audience", title: front === "ceo" ? "はじめての売上" : "はじめての拍手", lines };
}
