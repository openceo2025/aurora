import { HarbourCompanyId } from "@aurora/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Db } from "../db/types.ts";
import { portraitFor } from "./record.ts";

const Params = z.object({ company: HarbourCompanyId });

/**
 * 会社の社員の立ち絵（利用者が選んだ webp）。本人だけが読める。
 * 写しと出来事には版だけを入れ、画面は ?v=<版> を付けて読む（版が変われば読み直す）。
 */
export function registerHarbourPortraits(app: FastifyInstance, db: Db) {
  app.get("/api/harbour/portraits/:company", { preHandler: app.requireUser }, async (request, reply) => {
    const params = Params.safeParse(request.params);
    const userId = request.user?.userId;
    if (!params.success || !userId) return reply.code(404).send();
    const bytes = await portraitFor(db, userId, params.data.company);
    if (!bytes) return reply.code(404).send();
    return reply
      .header("Cache-Control", "private, max-age=86400")
      .header("X-Content-Type-Options", "nosniff")
      .type("image/webp")
      .send(bytes);
  });
}
