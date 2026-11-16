import type { FastifyInstance } from "fastify";
import { VERSION } from "../version.ts";

/** GET /api/health：動いていることと、版・時刻を返す。認証は要らない。データベースには触れない。 */
export function registerHealth(app: FastifyInstance): void {
  app.get("/api/health", async () => ({ ok: true as const, version: VERSION, time: app.now().toISOString() }));
}
