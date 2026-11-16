import type { FastifyInstance } from "fastify";

/**
 * GET /api/whoami：認証を通った利用者の番号を返す。
 * 認証の入口（requireUser）が動くことを確かめるための、小さな経路。T-002 が、本物の「自分の情報」の経路を作ったら、消してよい。
 */
export function registerWhoami(app: FastifyInstance): void {
  app.get("/api/whoami", { preHandler: app.requireUser }, async (request) => ({
    ok: true as const,
    userId: request.user?.userId,
  }));
}
