import { creativeRecipeIds, WorkView, type StoragePort } from "@aurora/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ConsentPolicy } from "../auth/consent-config.ts";
import type { Db } from "../db/types.ts";
import { isSelfContainedPage } from "./page.ts";
import { acceptedReaders } from "./town.ts";

const published = "(view ->> 'state' = 'released' and view ->> 'venue' = 'arcade')";
const arcadeRecipe = "view ->> 'recipeId' in ('quiz', 'minigame')";

const pageCsp =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; sandbox";
export { pageCsp };

export function registerArcade(app: FastifyInstance, db: Db, storage: StoragePort, consent: ConsentPolicy) {
  const preHandler = acceptedReaders(app, consent);
  app.get("/api/arcade", { preHandler }, async (request, reply) => {
    const rows = await db.query<{ view: unknown; mine: boolean }>(
      `select view, user_id = $1 as mine from works where ${arcadeRecipe} and ${published}
       order by view ->> 'releasedAt' desc, id desc limit 30`,
      [request.user?.userId],
    );
    const works = rows.flatMap(({ view, mine }) => {
      const work = WorkView.parse(view);
      const part = work.parts.find(({ kind }) => kind === "html");
      return part ? [{ id: work.id, title: work.title, pageKey: part.id, mine }] : [];
    });
    return reply.header("Cache-Control", "private, no-store").send({ works });
  });

  app.get("/media/:key/page", { preHandler }, async (request, reply) => {
    const key = z.object({ key: z.uuid() }).safeParse(request.params);
    if (!key.success) return reply.code(404).send();
    const [work] = await db.query(
      `select 1 from works where (${arcadeRecipe} or view ->> 'recipeId' = any($3::text[]))
       and (view ->> 'state' = 'released' or (user_id = $1 and view ->> 'state' = 'private'))
       and view -> 'parts' @> $2::jsonb`,
      [request.user?.userId, JSON.stringify([{ id: key.data.key, kind: "html" }]), creativeRecipeIds],
    );
    const bytes = work && (await storage.get(key.data.key));
    const html = bytes && Buffer.from(bytes).toString("utf8");
    if (!html || !isSelfContainedPage(html)) return reply.code(404).send();
    return reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", pageCsp)
      .type("text/html; charset=utf-8")
      .send(html);
  });
}
