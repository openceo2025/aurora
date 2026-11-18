import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { registerGameApi, type GameApiOptions } from "./api/game.ts";
import { registerHealth } from "./api/health.ts";
import { registerWhoami } from "./api/whoami.ts";
import type { AuthProvider, AuthUser } from "./auth/types.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db/types.ts";
import { loggerOptions } from "./logging.ts";

declare module "fastify" {
  interface FastifyRequest {
    /** 認証を通った利用者。requireUser を通る経路でだけ入る。 */
    user: AuthUser | null;
  }
  interface FastifyInstance {
    db: Db;
    /** いまの時刻。試験では、決まった時刻を渡す。 */
    now: () => Date;
    /** 認証が要る経路に付ける。通らなければ 401 を返す。 */
    requireUser: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown>;
  }
}

export interface AppDeps {
  readonly config: Config;
  readonly db: Db;
  readonly auth: AuthProvider;
  readonly game?: GameApiOptions;
  readonly now?: () => Date;
  /** 記録の出力先。省くと標準出力。試験で、記録の中身を調べるときに渡す。 */
  readonly logStream?: { write(message: string): void };
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  if (deps.config.env === "production" && deps.auth.mode === "fake") {
    throw new Error("本番の設定では、偽の認証を使えません。");
  }

  const app = Fastify({ logger: loggerOptions(deps.config.logLevel, deps.logStream) });

  app.decorate("db", deps.db);
  app.decorate("now", deps.now ?? (() => new Date()));
  app.decorateRequest("user", null);
  app.decorate("requireUser", async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await deps.auth.authenticate(request);
    if (!user) {
      return reply.code(401).send({ ok: false, code: "unauthorized", message: "ログインしてください。" });
    }
    request.user = user;
  });

  app.setNotFoundHandler((_request, reply) => {
    void reply.code(404).send({ ok: false, code: "not_found", message: "見つかりません。" });
  });
  app.setErrorHandler((error, request, reply) => {
    const status =
      typeof error === "object" &&
      error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode >= 400
        ? error.statusCode
        : 500;
    if (status >= 500) request.log.error({ err: error }, "予期しないエラー");
    void reply
      .code(status)
      .send(
        status >= 500
          ? { ok: false, code: "internal", message: "うまくいきませんでした。しばらくして、もう一度お試しください。" }
          : { ok: false, code: "invalid", message: "要求が正しくありません。" },
      );
  });

  registerHealth(app);
  registerWhoami(app);
  registerGameApi(app, deps.game);
  return app;
}
