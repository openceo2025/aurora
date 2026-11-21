import { Event, ResidentId, WorkId } from "@aurora/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const reaction = z.object({
  residentId: ResidentId,
  name: z.string(),
  kind: z.enum(["view", "like", "buy"]),
  coins: z.number().int().nonnegative(),
});

export function registerMarketHistory(app: FastifyInstance) {
  app.get("/api/works/:workId/reactions", { preHandler: app.requireUser }, async (request, reply) => {
    const params = z.object({ workId: WorkId }).safeParse(request.params);
    if (!params.success) return reply.code(404).send();
    const { workId } = params.data;
    const [work] = await app.db.query(
      "select 1 from works where id = $1 and user_id = $2 and view ->> 'state' = 'released'",
      [workId, request.user?.userId],
    );
    if (!work) return reply.code(404).send();

    const rows = await app.db.query(
      `select r.resident_id as "residentId", r.resident_name as name, r.kind, r.coins
       from market_reactions r join works w on w.id = r.work_id
       where w.id = $1 and w.user_id = $2 and w.view ->> 'state' = 'released' and r.delivered_at is not null
       order by r.delivered_at desc, r.due_at desc, r.resident_id,
         case r.kind when 'buy' then 0 when 'like' then 1 else 2 end
       limit 50`,
      [workId, request.user?.userId],
    );
    const entries = rows.reverse().map((row) => {
      const { kind, residentId, name, coins } = reaction.parse(row);
      return Event.parse({
        type: "market.reaction",
        from: "resident",
        workId,
        residentId,
        name,
        kind,
        ...(kind === "buy" ? { coins } : {}),
      });
    });
    return reply.header("Cache-Control", "private, no-store").send(entries);
  });
}
