import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { readProfile } from "../users/profile.ts";
import { challenge, cookieNames, inviteDigest, randomToken } from "./cookies.ts";
import { createAuthProvider, DEV_USER_HEADER } from "./index.ts";
import { createGoogleOAuth } from "./google.ts";

const origin = "https://aurora.example.test";
const config = loadConfig({
  NODE_ENV: "test",
  AUTH_MODE: "google",
  PUBLIC_ORIGIN: origin,
  GOOGLE_CLIENT_ID: "fake-client",
  GOOGLE_CLIENT_SECRET: "FAKE_CLIENT_SECRET",
  ADMIN_EMAILS: "OWNER@GMAIL.COM, external@example.test",
  CONSENT_VERSION: "trial-1",
  PROCESSING_COUNTRIES: "米国, 日本, 米国",
  LOG_LEVEL: "info",
});
const baseline = new Date("2026-11-18T04:00:00Z");
const code = "invite_example_code_A";
const codeOther = "invite_example_code_B";
const otherOrigin = "https://other.example.test";
const emails = ["member@example.test", "owner@gmail.com", "external@example.test"];

function cookieLines(response: LightMyRequestResponse) {
  const headers = response.headers["set-cookie"];
  return typeof headers === "string" ? [headers] : (headers ?? []);
}

class Browser {
  readonly jar = new Map<string, string>();
  readonly app: FastifyInstance;
  constructor(app: FastifyInstance) {
    this.app = app;
  }
  async request(method: "GET" | "POST", url: string, payload?: object, headers: InjectOptions["headers"] = {}) {
    const response = await this.app.inject({
      method,
      url,
      payload,
      headers: {
        cookie: this.cookie(),
        ...(method === "POST" ? { origin } : {}),
        ...headers,
      },
    });
    for (const item of cookieLines(response)) {
      const [pair] = item.split(";");
      const at = pair?.indexOf("=") ?? -1;
      if (!pair || at < 1) continue;
      const key = pair.slice(0, at);
      const value = pair.slice(at + 1);
      if (value) this.jar.set(key, value);
      else this.jar.delete(key);
    }
    return response;
  }
  cookie() {
    return [...this.jar].map(([name, value]) => name + "=" + value).join("; ");
  }
  async start() {
    const response = await this.request("POST", "/api/auth/start", {});
    expect(response.statusCode).toBe(200);
    for (const item of cookieLines(response)) expect(item).toContain("Path=/;");
    return new URL(response.json().url);
  }
  async entry() {
    return (await this.request("GET", "/api/auth/entry")).json();
  }
  async invite(value: string) {
    return this.request("POST", "/api/auth/invite", { code: value });
  }
}

type Pending = { expectedChallenge: string; claims: Record<string, unknown> };

describe("T-002 Google ログインと登録", () => {
  let app: FastifyInstance;
  let db: Db;
  let base: string;
  let time = baseline;
  const now = () => time;
  const log: string[] = [];
  const providerCodes = new Map<string, Pending>();
  const called: string[] = [];
  const pauses = new Map<string, () => Promise<void>>();

  function authorize(url: URL, subject: string, claims: Record<string, unknown> = {}, corrupt = false) {
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("redirect_uri")).toBe(origin + "/api/auth/callback");
    const verifierHash = url.searchParams.get("code_challenge");
    const nonce = url.searchParams.get("nonce");
    expect(verifierHash).toMatch(/^[\w-]{43}$/);
    expect(nonce).toMatch(/^[\w-]{43}$/);
    const one = "GOOGLE_CODE_" + randomUUID();
    const seconds = Math.floor(time.getTime() / 1000);
    providerCodes.set(one, {
      expectedChallenge: corrupt ? challenge("different-verifier") : (verifierHash ?? ""),
      claims: {
        nonce,
        iss: "https://accounts.google.com",
        aud: "fake-client",
        sub: subject,
        exp: seconds + 600,
        iat: seconds,
        email: emails[0],
        email_verified: true,
        name: "テスト利用者",
        ...claims,
      },
    });
    return {
      one,
      query: "/api/auth/callback?" + new URLSearchParams({ state: url.searchParams.get("state") ?? "", code: one }),
    };
  }

  beforeAll(async () => {
    db = await createPgliteDb();
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    if (!config.google) throw new Error("試験設定がありません。");
    const google = createGoogleOAuth(config.google, origin, now, async (target, init) => {
      expect(target).toBe("https://oauth2.googleapis.com/token");
      expect(init).toMatchObject({ method: "POST", redirect: "error" });
      if (!(init?.body instanceof URLSearchParams)) throw new Error("認可コードがありません。");
      const body = init.body;
      expect(body.get("client_secret")).toBe("FAKE_CLIENT_SECRET");
      expect(body.get("redirect_uri")).toBe(origin + "/api/auth/callback");
      expect(body.get("grant_type")).toBe("authorization_code");
      const code = body.get("code") ?? "";
      called.push(code);
      const info = providerCodes.get(code);
      providerCodes.delete(code);
      if (!info || info.expectedChallenge !== challenge(body.get("code_verifier") ?? "")) {
        return Response.json({ error: "invalid_grant", detail: "PRIVATE_PROVIDER_FAILURE" }, { status: 400 });
      }
      await pauses.get(code)?.();
      const payload = Buffer.from(JSON.stringify(info.claims)).toString("base64url");
      return Response.json({
        id_token: "FAKE_HEADER." + payload + ".FAKE_SIGNATURE",
        access_token: "GOOGLE_ACCESS_TOKEN",
      });
    });
    app = await buildApp({
      config,
      db,
      now,
      game: { pollMs: 20 },
      auth: createAuthProvider(config, db, now, google),
      logStream: { write: (line) => void log.push(line) },
    });
    base = await app.listen({ host: "127.0.0.1", port: 0 });
  });
  beforeEach(async () => {
    time = baseline;
    await db.exec(
      "truncate users, sessions, consents, invites, auth_attempts, auth_registrations, command_results, homes, agents, home_scenes, work_applause, morning_reports_seen",
    );
    await db.query("insert into invites values ($1, 1), ($2, 2)", [inviteDigest(code), inviteDigest(codeOther)]);
    log.length = 0;
    called.length = 0;
    providerCodes.clear();
    pauses.clear();
  });
  afterAll(async () => {
    await app?.close();
    await db?.close();
  });

  async function login(browser: Browser, sub: string, claims?: Record<string, unknown>) {
    const attempt = authorize(await browser.start(), sub, claims);
    const response = await browser.request("GET", attempt.query);
    expect(response.statusCode).toBe(303);
    expect(response.headers.location).toBe("/");
    return { attempt, response };
  }

  function command(browser: Browser, message: object, commandId = randomUUID(), headers?: InjectOptions["headers"]) {
    return browser.request("POST", "/api/command", { commandId, command: message }, headers);
  }

  it("招待で初回登録し、版つきの同意だけを通し、同じ利用者に再ログインしてログアウトする", async () => {
    const browser = new Browser(app);
    expect(await browser.entry()).toEqual({ step: "login", available: true });
    const { attempt, response } = await login(browser, "google-user-1");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(await browser.entry()).toEqual({ step: "invite" });
    expect((await browser.request("GET", "/api/whoami")).statusCode).toBe(401);
    expect((await browser.invite("")).json()).toEqual({ code: "invite_required" });
    expect((await browser.invite("unknown_valid_code_1")).json()).toEqual({ code: "invite_invalid" });
    const registered = await browser.invite(code);
    expect(registered.statusCode).toBe(200);
    for (const item of cookieLines(registered)) expect(item).toMatch(/Path=\/;.*HttpOnly; Secure; SameSite=Lax/);
    expect(await browser.entry()).toEqual({
      step: "consent",
      version: config.consent.version,
      countries: ["日本", "米国"],
    });
    const before = await browser.request("GET", "/api/view");
    const user = before.json().profile.userId;
    expect(before.json().profile).toMatchObject({ accepted: false, monthlySpendCapYen: 10000 });
    expect((await browser.request("GET", "/api/stream")).json()).toMatchObject({ code: "not_accepted" });
    const talk = { type: "profile.set_call_name", callName: "あなた" };
    const denied = await command(browser, talk);
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ code: "not_accepted" });
    expect(
      (await command(browser, { type: "profile.accept", adult: false, consentVersion: config.consent.version }))
        .statusCode,
    ).toBe(400);
    expect((await command(browser, { type: "profile.accept", adult: true, consentVersion: "old-1" })).statusCode).toBe(
      400,
    );
    const accept = { type: "profile.accept", adult: true, consentVersion: config.consent.version };
    expect((await command(browser, accept, undefined, { origin: otherOrigin })).statusCode).toBe(403);
    const key = randomUUID();
    expect((await command(browser, accept, key)).statusCode).toBe(200);
    expect((await command(browser, accept, key)).statusCode).toBe(200);
    expect((await command(browser, accept)).statusCode).toBe(200);
    expect((await command(browser, talk)).statusCode).toBe(200);
    expect(await browser.entry()).toEqual({ step: "ready" });
    const consents = await db.query("select consent_version, processing_countries, adult, accepted_at from consents");
    expect(consents).toEqual([
      {
        consent_version: config.consent.version,
        processing_countries: ["日本", "米国"],
        adult: true,
        accepted_at: baseline,
      },
    ]);
    expect((await readProfile(db, user, { ...config.consent, countries: ["米国"] }))?.accepted).toBe(false);
    expect((await readProfile(db, user, { ...config.consent, version: "trial-2" }))?.accepted).toBe(false);

    const originalCookies = browser.cookie();
    const { response: next } = await login(browser, "google-user-1", { email: "renamed@example.test" });
    expect(next.statusCode).toBe(303);
    expect(browser.cookie()).not.toBe(originalCookies);
    expect((await browser.request("GET", "/api/whoami")).json()).toEqual({ ok: true, userId: user });
    expect((await app.inject({ url: "/api/whoami", headers: { cookie: originalCookies } })).statusCode).toBe(401);
    expect((await browser.request("POST", "/api/auth/logout", {}, { origin: otherOrigin })).statusCode).toBe(403);
    const sessionCopy = browser.cookie();
    expect((await browser.request("POST", "/api/auth/logout", {})).statusCode).toBe(200);
    expect((await app.inject({ url: "/api/whoami", headers: { cookie: sessionCopy } })).statusCode).toBe(401);
    expect(await browser.entry()).toEqual({ step: "login", available: true });

    const logged = log.join("");
    expect(logged).toContain("/api/auth/callback");
    const checked = [
      attempt.one,
      code,
      ...emails,
      "FAKE_CLIENT_SECRET",
      "GOOGLE_ACCESS_TOKEN",
      "FAKE_SIGNATURE",
      ...[...originalCookies.matchAll(/=([^;]+)/g)].map((match) => match[1] ?? ""),
    ];
    for (const secret of checked) expect(logged).not.toContain(secret);
    expect(logged).not.toMatch(/\?state=|\?code=/);
  });

  it("違うブラウザー、違う state、成功後の再送、PKCE 不一致を弾く", async () => {
    const browser = new Browser(app);
    const other = new Browser(app);
    const url = await browser.start();
    await other.start();
    const attempt = authorize(url, "user-state");
    const badState = url.searchParams.get("state") ?? "";
    const changed = attempt.query.replace(badState, randomToken());
    expect((await other.request("GET", attempt.query)).headers.location).toBe("/?login=failed");
    expect((await browser.request("GET", changed)).headers.location).toBe("/?login=failed");
    expect(called).toEqual([]);
    expect((await browser.request("GET", attempt.query)).headers.location).toBe("/");
    expect((await browser.request("GET", attempt.query)).headers.location).toBe("/?login=failed");
    expect(called).toEqual([attempt.one]);

    const bad = authorize(await other.start(), "user-pkce", {}, true);
    expect((await other.request("GET", bad.query)).headers.location).toBe("/?login=failed");
    expect((await other.request("GET", bad.query)).headers.location).toBe("/?login=failed");
    expect(await other.entry()).toMatchObject({ step: "login" });
    expect(called).toEqual([attempt.one, bad.one]);
    expect(log.join("")).not.toContain("PRIVATE_PROVIDER_FAILURE");
  });

  it("Google の発行先・nonce・有効期限を確かめ、無関係なメールでは招待を省かない", async () => {
    const browser = new Browser(app);
    for (const claims of [
      { aud: "different-client" },
      { azp: "different-client" },
      { nonce: randomToken() },
      { iss: "https://other.example.test" },
      { exp: 1 },
    ]) {
      const bad = authorize(await browser.start(), "user-bad-claim", claims);
      expect((await browser.request("GET", bad.query)).headers.location).toBe("/?login=failed");
      expect(await browser.entry()).toMatchObject({ step: "login" });
    }
    await login(browser, "unverified-admin", { email: emails[1], email_verified: false });
    expect(await browser.entry()).toEqual({ step: "invite" });
    await login(browser, "external-email", { email: emails[2] });
    expect(await browser.entry()).toEqual({ step: "invite" });
    await login(browser, "owner", { email: emails[1] });
    expect(await browser.entry()).toMatchObject({ step: "consent" });
    expect(await db.query("select google_sub from users")).toEqual([{ google_sub: "owner" }]);
    expect(await db.query("select uses_remaining from invites where code_hash = $1", [inviteDigest(code)])).toEqual([
      { uses_remaining: 1 },
    ]);
  });

  it("残り1回を同時に使うと一方だけが登録され、別人のセッションを混ぜても通らない", async () => {
    const a = new Browser(app);
    const b = new Browser(app);
    await login(a, "user-a");
    await login(b, "user-b");
    const results = await Promise.all([a.invite(code), b.invite(code)]);
    expect(results.map((result) => result.statusCode).sort()).toEqual([200, 409]);
    expect(results.find((result) => result.statusCode === 409)?.json()).toEqual({ code: "invite_exhausted" });
    const loser = results[0]?.statusCode === 409 ? a : b;
    expect((await loser.invite(codeOther)).statusCode).toBe(200);
    const userA = (await a.request("GET", "/api/whoami")).json().userId;
    const userB = (await b.request("GET", "/api/whoami")).json().userId;
    expect(userA).not.toBe(userB);
    const stolenToken = a.jar.get(cookieNames.session);
    const binding = b.jar.get(cookieNames.browser);
    expect(
      (
        await b.request("GET", "/api/whoami", undefined, {
          cookie: cookieNames.session + "=" + stolenToken + "; " + cookieNames.browser + "=" + binding,
        })
      ).statusCode,
    ).toBe(401);
    expect((await b.request("GET", "/api/whoami", undefined, { [DEV_USER_HEADER]: userA })).json()).toEqual({
      ok: true,
      userId: userB,
    });
  });

  it("コード交換中にログアウトしたら、交換の返事が後から来てもログインしない", async () => {
    const browser = new Browser(app);
    const attempt = authorize(await browser.start(), "owner-cancelled", { email: emails[1] });
    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    pauses.set(attempt.one, () => {
      started.resolve();
      return finish.promise;
    });
    const callback = browser.request("GET", attempt.query);
    await started.promise;
    try {
      expect((await browser.request("POST", "/api/auth/logout", {})).statusCode).toBe(200);
    } finally {
      finish.resolve();
    }
    expect((await callback).headers.location).toBe("/?login=failed");
    expect(await db.query("select id from users")).toEqual([]);
    expect(await browser.entry()).toMatchObject({ step: "login" });
  });

  it("ログアウトすると、開始済みの出来事の配信も閉じる", async () => {
    const browser = new Browser(app);
    await login(browser, "stream-owner", { email: emails[1] });
    await command(browser, { type: "profile.accept", adult: true, consentVersion: config.consent.version });
    const response = await fetch(base + "/api/stream", {
      headers: { cookie: browser.cookie() },
      signal: AbortSignal.timeout(4000),
    });
    expect(response.status).toBe(200);
    const stream = response.body?.getReader();
    if (!stream) throw new Error("配信がありません。");
    try {
      expect((await stream.read()).done).toBe(false);
      expect((await browser.request("POST", "/api/auth/logout", {})).statusCode).toBe(200);
      expect((await stream.read()).done).toBe(true);
    } finally {
      await stream.cancel();
    }
  });

  it("認可の開始、招待の手続き、セッションには期限がある", async () => {
    const browser = new Browser(app);
    const attempt = authorize(await browser.start(), "user-expiring");
    time = new Date(baseline.getTime() + 11 * 60_000);
    expect((await browser.request("GET", attempt.query)).headers.location).toBe("/?login=failed");
    expect(called).toEqual([]);
    await login(browser, "user-expiring");
    time = new Date(time.getTime() + 16 * 60_000);
    expect(await browser.entry()).toMatchObject({ step: "login" });
    expect((await browser.invite(code)).json()).toEqual({ code: "login_required" });
    await login(browser, "user-expiring");
    expect((await browser.invite(code)).statusCode).toBe(200);
    time = new Date(time.getTime() + 7 * 24 * 60 * 60_000);
    expect((await browser.request("GET", "/api/view")).statusCode).toBe(401);
  });
});
