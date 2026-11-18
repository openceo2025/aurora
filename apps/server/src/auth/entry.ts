import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Config } from "../config.ts";
import type { Db } from "../db/types.ts";
import { readProfile } from "../users/profile.ts";
import {
  challenge,
  clearCookie,
  cookie,
  digest,
  invitePattern,
  randomToken,
  sameOrigin,
  setCookie,
  tokenPattern,
} from "./cookies.ts";
import type { GoogleOAuth } from "./google.ts";
import { createUser, findUser, lockIdentity, useInvite } from "./records.ts";
import { sessions } from "./session.ts";
import type { AuthProvider } from "./types.ts";

const ATTEMPT_SECONDS = 10 * 60;
const REGISTER_SECONDS = 15 * 60;
const Callback = z.object({
  state: z.string().regex(tokenPattern),
  code: z.string().min(1).max(4096).optional(),
  error: z.string().max(256).optional(),
});
const Invite = z.object({ code: z.string().trim().max(128) });

export function createEntryAuth(config: Config, db: Db, now: () => Date, oauth: GoogleOAuth): AuthProvider {
  const session = sessions(config.sessionSecret);
  const browserHash = (browser: string) => digest(config.sessionSecret, "oauth-browser", browser);
  const registrationHash = (request: FastifyRequest) => {
    const token = cookie(request, "registration");
    const browser = cookie(request, "browser");
    return token && browser ? digest(config.sessionSecret, "registration", browser, token) : undefined;
  };
  const auth = (request: FastifyRequest) => session.authenticate(db, request, now());
  const expiry = (seconds: number) => new Date(now().getTime() + seconds * 1000).toISOString();

  async function checkOrigin(request: FastifyRequest, reply: FastifyReply) {
    if (!sameOrigin(request, config.publicOrigin)) return reply.code(403).send({ code: "invalid" });
  }

  async function register(app: FastifyInstance) {
    await app.register(
      async (entry) => {
        entry.addHook("onRequest", async (_request, reply) => {
          void reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
        });

        entry.get("/entry", async (request) => {
          const user = await auth(request);
          if (user) {
            const profile = await readProfile(db, user.userId, config.consent);
            if (profile?.accepted) return { step: "ready" };
            if (profile) return { step: "consent", ...config.consent };
          }
          const pending = registrationHash(request);
          if (
            pending &&
            (
              await db.query("select 1 from auth_registrations where ticket_hash = $1 and expires_at > $2", [
                pending,
                now().toISOString(),
              ])
            ).length
          ) {
            return { step: "invite" };
          }
          return { step: "login", available: true };
        });

        entry.post("/start", { preHandler: checkOrigin }, async (request, reply) => {
          const browser = cookie(request, "browser") ?? randomToken();
          const state = randomToken();
          const verifier = randomToken();
          const nonce = randomToken();
          const pending = registrationHash(request);
          await db.transaction(async (tx) => {
            await tx.query("delete from auth_attempts where expires_at <= $1", [now().toISOString()]);
            await tx.query("delete from auth_registrations where expires_at <= $1 or ticket_hash = $2", [
              now().toISOString(),
              pending ?? null,
            ]);
            await tx.query(
              `insert into auth_attempts (browser_hash, state_hash, verifier, nonce, expires_at) values ($1, $2, $3, $4, $5)
             on conflict (browser_hash) do update set state_hash = excluded.state_hash, verifier = excluded.verifier,
               nonce = excluded.nonce, expires_at = excluded.expires_at, used = false`,
              [browserHash(browser), challenge(state), verifier, nonce, expiry(ATTEMPT_SECONDS)],
            );
          });
          session.rememberBrowser(reply, browser);
          clearCookie(reply, "registration");
          return { url: oauth.authorizationUrl({ state, challenge: challenge(verifier), nonce }) };
        });

        entry.get("/callback", async (request, reply) => {
          const query = Callback.safeParse(request.query);
          const browser = cookie(request, "browser");
          const failed = () => reply.redirect("/?login=failed", 303);
          if (!browser || !query.success) return failed();
          const browserKey = browserHash(browser);
          const stateKey = challenge(query.data.state);
          const [attempt] = await db.query<{ verifier: string; nonce: string }>(
            `update auth_attempts set used = true
             where browser_hash = $1 and state_hash = $2 and expires_at > $3 and not used
             returning verifier, nonce`,
            [browserKey, stateKey, now().toISOString()],
          );
          if (!attempt) return failed();

          const identity =
            query.data.code && !query.data.error
              ? await oauth.exchange({ code: query.data.code, ...attempt }).catch(() => undefined)
              : undefined;
          const apply = await db.transaction(async (tx) => {
            const [current] = await tx.query<{ live: boolean }>(
              `delete from auth_attempts where browser_hash = $1 and state_hash = $2
               returning expires_at > $3::timestamptz as live`,
              [browserKey, stateKey, now().toISOString()],
            );
            // コード交換中にログアウトした、あるいは新しいログインを始めた場合は続けない。
            if (!current?.live || !identity) return;
            await lockIdentity(tx, identity.sub);
            const existing = await findUser(tx, identity.sub);
            const admin = identity.adminEmail && config.adminEmails.includes(identity.adminEmail);
            if (existing || admin) {
              const userId = existing ?? (await createUser(tx, identity, now()));
              return session.open(tx, request, userId, now());
            }

            const token = randomToken();
            await tx.query(
              "insert into auth_registrations (ticket_hash, google_sub, display_name, expires_at) values ($1, $2, $3, $4)",
              [
                digest(config.sessionSecret, "registration", browser, token),
                identity.sub,
                identity.displayName,
                expiry(REGISTER_SECONDS),
              ],
            );
            // 新規利用者の手続きと、同じ端末にあった別の利用者のセッションを混ぜない。
            await session.revoke(tx, request);
            return (response: FastifyReply) => {
              clearCookie(response, "session");
              setCookie(response, "registration", token, REGISTER_SECONDS);
            };
          });
          if (!apply) return failed();
          apply(reply);
          return reply.redirect("/", 303);
        });

        entry.post("/invite", { preHandler: checkOrigin }, async (request, reply) => {
          const pending = registrationHash(request);
          if (!pending) return reply.code(401).send({ code: "login_required" });
          const input = Invite.safeParse(request.body);
          if (!input.success) return reply.code(400).send({ code: "invite_invalid" });
          const { code } = input.data;
          if (!code) return reply.code(400).send({ code: "invite_required" });
          if (!invitePattern.test(code)) return reply.code(400).send({ code: "invite_invalid" });

          const outcome = await db.transaction(async (tx) => {
            const [identity] = await tx.query<{ sub: string; displayName: string }>(
              `select google_sub as sub, display_name as "displayName" from auth_registrations
             where ticket_hash = $1 and expires_at > $2 for update`,
              [pending, now().toISOString()],
            );
            if (!identity) return "login_required";
            await lockIdentity(tx, identity.sub);
            let userId = await findUser(tx, identity.sub);
            if (!userId) {
              const used = await useInvite(tx, code);
              if (used !== "used") return used;
              userId = await createUser(tx, identity, now());
            }
            await tx.query("delete from auth_registrations where ticket_hash = $1", [pending]);
            return session.open(tx, request, userId, now());
          });
          if (typeof outcome === "string") {
            return reply
              .code(outcome === "login_required" ? 401 : outcome === "invite_exhausted" ? 409 : 400)
              .send({ code: outcome });
          }
          outcome(reply);
          clearCookie(reply, "registration");
          return { ok: true };
        });

        entry.post("/logout", { preHandler: checkOrigin }, async (request, reply) => {
          const pending = registrationHash(request);
          const browser = cookie(request, "browser");
          await db.transaction(async (tx) => {
            if (browser) await tx.query("delete from auth_attempts where browser_hash = $1", [browserHash(browser)]);
            if (pending) await tx.query("delete from auth_registrations where ticket_hash = $1", [pending]);
            await session.revoke(tx, request);
          });
          session.clear(reply);
          return { ok: true };
        });
      },
      { prefix: "/api/auth" },
    );
  }

  return { mode: "google", authenticate: auth, register };
}
