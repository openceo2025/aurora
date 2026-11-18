import { UserId } from "@aurora/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Queryable } from "../db/types.ts";
import { clearCookie, cookie, digest, randomToken, setCookie } from "./cookies.ts";

const SESSION_SECONDS = 7 * 24 * 60 * 60;

export function sessions(secret: string) {
  const sessionHash = (browser: string, token: string) => digest(secret, "session", browser, token);

  const current = (request: FastifyRequest) => {
    const browser = cookie(request, "browser");
    const token = cookie(request, "session");
    return browser && token ? sessionHash(browser, token) : undefined;
  };

  async function revoke(tx: Queryable, request: FastifyRequest) {
    const hash = current(request);
    if (hash) await tx.query("delete from sessions where token_hash = $1", [hash]);
  }

  return {
    async authenticate(tx: Queryable, request: FastifyRequest, now: Date) {
      const hash = current(request);
      if (!hash) return null;
      const [row] = await tx.query<{ id: string }>(
        "select user_id as id from sessions where token_hash = $1 and expires_at > $2",
        [hash, now.toISOString()],
      );
      return row ? { userId: UserId.parse(row.id) } : null;
    },
    async open(tx: Queryable, request: FastifyRequest, userId: UserId, now: Date) {
      await revoke(tx, request);
      await tx.query("delete from sessions where expires_at <= $1", [now.toISOString()]);
      const browser = randomToken();
      const token = randomToken();
      await tx.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)", [
        sessionHash(browser, token),
        userId,
        new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString(),
      ]);
      return (reply: FastifyReply) => {
        setCookie(reply, "browser", browser, SESSION_SECONDS);
        setCookie(reply, "session", token, SESSION_SECONDS);
      };
    },
    revoke,
    clear(reply: FastifyReply) {
      clearCookie(reply, "browser");
      clearCookie(reply, "session");
      clearCookie(reply, "registration");
    },
    rememberBrowser(reply: FastifyReply, browser: string) {
      setCookie(reply, "browser", browser, SESSION_SECONDS);
    },
  };
}
