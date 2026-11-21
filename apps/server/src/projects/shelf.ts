import { HomeId, WorkId, WorkView } from "@aurora/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";

const pageSize = 20;

export function registerStoryShelf(app: FastifyInstance) {
  app.get("/api/homes/:homeId/stories", { preHandler: app.requireUser }, async (request, reply) => {
    const params = z.object({ homeId: HomeId }).safeParse(request.params);
    const query = z.object({ before: WorkId.optional() }).safeParse(request.query);
    if (!params.success || !query.success) return reply.code(404).send();
    const home = params.data.homeId;
    const user = request.user?.userId;
    const before = query.data.before ?? null;
    const [owned] = await app.db.query(
      `select 1 from homes h where h.id = $1 and h.user_id = $2 and h.front = 'oshi'
       and ($3::uuid is null or exists (
         select 1 from works where id = $3 and home_id = h.id and user_id = h.user_id and view ->> 'recipeId' = 'story'
       ))`,
      [home, user, before],
    );
    if (!owned) return reply.code(404).send();

    const rows = await app.db.query<{ view: unknown }>(
      `select w.view from works w
       where w.home_id = $1 and w.user_id = $2 and w.view ->> 'recipeId' = 'story'
       and ($3::uuid is null or (w.view ->> 'completedAt', w.id) < (
         select b.view ->> 'completedAt', b.id from works b
         where b.id = $3 and b.home_id = $1 and b.user_id = $2
       ))
       order by w.view ->> 'completedAt' desc, w.id desc
       limit $4`,
      [home, user, before, pageSize + 1],
    );
    const works = rows.slice(0, pageSize).map(({ view }) => WorkView.parse(view));
    return reply.header("Cache-Control", "private, no-store").send({
      works,
      before: rows.length > pageSize ? works.at(-1)?.id : undefined,
    });
  });
}
