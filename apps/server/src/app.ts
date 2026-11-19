import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { registerGameApi, type GameApiOptions } from "./api/game.ts";
import { registerHealth } from "./api/health.ts";
import { registerWhoami } from "./api/whoami.ts";
import { createAuthProvider } from "./auth/index.ts";
import type { AuthProvider, AuthUser } from "./auth/types.ts";
import type { Config } from "./config.ts";
import type { Db } from "./db/types.ts";
import { loggerOptions } from "./logging.ts";
import { acceptProfile } from "./users/accept.ts";
import { readProfile } from "./users/profile.ts";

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
  readonly auth?: AuthProvider;
  readonly game?: GameApiOptions;
  readonly now?: () => Date;
  /** 記録の出力先。省くと標準出力。試験で、記録の中身を調べるときに渡す。 */
  readonly logStream?: { write(message: string): void };
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const now = deps.now ?? (() => new Date());
  const auth = deps.auth ?? createAuthProvider(deps.config, deps.db, now);
  if (deps.config.env === "production" && auth.mode === "fake") {
    throw new Error("本番の設定では、偽の認証を使えません。");
  }

  const app = Fastify({ logger: loggerOptions(deps.config.logLevel, deps.logStream) });

  app.decorate("db", deps.db);
  app.decorate("now", now);
  app.decorateRequest("user", null);
  app.decorate("requireUser", async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await auth.authenticate(request);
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
  if (auth.register) await auth.register(app);
  else {
    app.get("/api/auth/entry", async (_request, reply) => {
      void reply.header("Cache-Control", "no-store");
      return { step: "login", available: false };
    });
  }
  registerGameApi(app, {
    ...deps.game,
    ...(auth.mode === "google"
      ? {
          writeOrigin: deps.config.publicOrigin,
          streamUser: auth.authenticate,
        }
      : {}),
    async projection(tx, userId, at) {
      const result = await deps.game?.projection?.(tx, userId, at);
      const profile = result?.profile ?? (await readProfile(tx, userId, deps.config.consent));
      return { ...result, profile };
    },
    commands: { "profile.accept": acceptProfile(deps.config.consent), ...deps.game?.commands },
  });
  return app;
}
