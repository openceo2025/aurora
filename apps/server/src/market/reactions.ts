import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Economy, IsoTime, Resident, ResidentId, UserId, WorkView, type Recipe } from "@aurora/contracts";
import { scheduleReactions } from "@aurora/core";
import { z } from "zod";
import type { CommandContext } from "../commands/types.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import type { createLedger } from "../ledger/index.ts";

export async function loadMarket() {
  const root = new URL("../../../../content/", import.meta.url);
  const [residents, economy] = await Promise.all(
    ["residents.json", "economy.json"].map((file) => readFile(new URL(file, root), "utf8")),
  );
  return {
    residents: z.object({ residents: z.array(Resident) }).parse(JSON.parse(residents!)).residents,
    economy: Economy.parse(JSON.parse(economy!)),
  };
}

const Reaction = z.object({
  view: WorkView,
  residentId: ResidentId,
  name: z.string(),
  kind: z.enum(["view", "like", "buy"]),
  coins: z.number().int().nonnegative(),
});
const unreviewed = {
  scores: { fun: 50, original: 50, finish: 50, clear: 50, moving: 50 },
  tags: [],
};

export function createMarket(
  db: Db,
  ledger: Pick<ReturnType<typeof createLedger>, "changeCoinsIn">,
  { residents, economy }: Awaited<ReturnType<typeof loadMarket>>,
  now = () => new Date(),
) {
  const names = new Map(residents.map(({ id, name }) => [id, name]));
  async function schedule(context: Pick<CommandContext, "tx" | "userId" | "at">, work: WorkView, recipe: Recipe) {
    const previous = await context.tx.query(
      "select 1 from works where user_id = $1 and id <> $2 and view ->> 'releasedAt' is not null limit 1",
      [context.userId, work.id],
    );
    const reactions = scheduleReactions({
      review: work.review ?? unreviewed,
      recipe,
      residents,
      economy,
      releasedAt: context.at,
      seed: createHash("sha256").update(work.id).digest().readUInt32BE(),
      firstWork: previous.length === 0,
    });
    await context.tx.query(
      `insert into market_reactions (work_id,resident_id,resident_name,kind,coins,due_at)
       select $1, entry.id, entry.name, entry.kind, entry.coins, entry.at
       from jsonb_to_recordset($2::jsonb) as entry(id text,name text,kind text,coins integer,at timestamptz)
       on conflict do nothing`,
      [
        work.id,
        JSON.stringify(
          reactions.map((reaction) => ({
            id: reaction.residentId,
            name: names.get(reaction.residentId),
            kind: reaction.kind,
            at: reaction.at,
            coins: reaction.kind === "buy" ? reaction.coins : 0,
          })),
        ),
      ],
    );
  }

  async function workOne() {
    const at = IsoTime.parse(now().toISOString());
    const [next] = await db.query<{ userId: string }>(
      `select w.user_id as "userId" from market_reactions r join works w on w.id = r.work_id
       where r.delivered_at is null and r.due_at <= $1 order by r.due_at, w.id limit 1`,
      [at],
    );
    if (!next) return false;
    const user = UserId.parse(next.userId);
    return db.transaction(async (tx) => {
      await tx.query("select pg_advisory_xact_lock(3005, hashtext($1::text))", [user]);
      const [row] = await tx.query(
        `select w.view, r.resident_id as "residentId", r.resident_name as name, r.kind, r.coins
         from market_reactions r join works w on w.id = r.work_id
         where r.delivered_at is null and r.due_at <= $1 and w.user_id = $2
         order by r.due_at, r.work_id, r.resident_id,
           case r.kind when 'view' then 0 when 'like' then 1 else 2 end
         limit 1 for update of r,w`,
        [at, user],
      );
      if (!row) return false;
      const { view: work, residentId, name, kind, coins } = Reaction.parse(row);
      if (work.state === "released") {
        const key = kind === "view" ? "views" : kind === "like" ? "likes" : "buys";
        work.residents[key]++;
        work.coins += coins;
        if (coins > 0) {
          const ref = `market:${work.id}:${residentId}`;
          await ledger.changeCoinsIn(tx, user, at, ref, { kind: "market_sale", coins, ref });
        }
        await tx.query("update works set view = $2 where id = $1", [work.id, JSON.stringify(work)]);
        await appendEvent(
          tx,
          user,
          at,
          {
            type: "market.reaction",
            workId: work.id,
            from: "resident",
            residentId,
            name,
            kind,
            ...(kind === "buy" ? { coins, text: "作品が購入されました" } : {}),
          },
          work.homeId,
        );
      }
      await tx.query("update market_reactions set delivered_at=$4 where work_id=$1 and resident_id=$2 and kind=$3", [
        work.id,
        residentId,
        kind,
        at,
      ]);
      return true;
    });
  }
  return { schedule, workOne };
}
