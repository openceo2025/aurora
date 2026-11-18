import { CommandEnvelope } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import { buildApp, type AppDeps } from "./app.ts";
import {
  DEFAULT_DEV_USER_ID,
  DEV_USER_HEADER,
  createAuthProvider,
  createFakeAuth,
  createUnconfiguredGoogleAuth,
} from "./auth/index.ts";
import { loadConfig } from "./config.ts";
import type { Db, Queryable } from "./db/types.ts";
import { serializeError } from "./logging.ts";

// この試験は、データベースに触れない。使われたら失敗する部品を渡しておく。
const unusedTx: Queryable = {
  query: async () => {
    throw new Error("データベースは使わないはず");
  },
  exec: async () => {
    throw new Error("データベースは使わないはず");
  },
};
const unusedDb: Db = {
  kind: "pglite",
  ...unusedTx,
  transaction: async () => {
    throw new Error("データベースは使わないはず");
  },
  close: async () => {},
};

const NOW = new Date("2026-11-16T09:30:00.000Z");
const productionEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://aurora:pw@db.example.test/aurora",
  SESSION_SECRET: "s".repeat(40),
  PUBLIC_ORIGIN: "https://aurora.example.test",
  AUTH_MODE: "google",
  GOOGLE_CLIENT_ID: "client.example",
  GOOGLE_CLIENT_SECRET: "fake-client-secret",
  CONSENT_VERSION: "trial-1",
  PROCESSING_COUNTRIES: "米国",
  LOG_LEVEL: "silent",
};

function devDeps(overrides: Partial<AppDeps> = {}): AppDeps {
  const config = loadConfig({ NODE_ENV: "test" });
  return { config, db: unusedDb, auth: createAuthProvider(config, unusedDb), now: () => NOW, ...overrides };
}

describe("GET /api/health", () => {
  it("動いていることと、版・時刻を返す", async () => {
    const app = await buildApp(devDeps());
    const response = await app.inject({ method: "GET", url: "/api/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ok: true,
      version: expect.stringMatching(/^\d+\.\d+\.\d+/),
      time: NOW.toISOString(),
    });
    await app.close();
  });

  it("認証なしで読める", async () => {
    const app = await buildApp(devDeps({ auth: createUnconfiguredGoogleAuth() }));
    expect((await app.inject({ method: "GET", url: "/api/health" })).statusCode).toBe(200);
    await app.close();
  });

  it("ない経路は、決まった形の 404 を返す", async () => {
    const app = await buildApp(devDeps());
    const response = await app.inject({ method: "GET", url: "/api/nothing" });
    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ ok: false, code: "not_found" });
    await app.close();
  });
});

describe("認証の入口（偽の認証）", () => {
  it("開発では、ヘッダーなしで、既定の偽の利用者になる", async () => {
    const app = await buildApp(devDeps());
    const response = await app.inject({ method: "GET", url: "/api/whoami" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, userId: DEFAULT_DEV_USER_ID });
    await app.close();
  });

  it("ヘッダーで、ほかの偽の利用者に切り替えられる", async () => {
    const app = await buildApp(devDeps());
    const other = "11111111-1111-4111-8111-111111111111";
    const response = await app.inject({ method: "GET", url: "/api/whoami", headers: { [DEV_USER_HEADER]: other } });
    expect(response.json()).toEqual({ ok: true, userId: other });
    await app.close();
  });

  it("利用者の番号の形が正しくなければ、認証を通さない", async () => {
    const app = await buildApp(devDeps());
    const response = await app.inject({ method: "GET", url: "/api/whoami", headers: { [DEV_USER_HEADER]: "admin" } });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ ok: false, code: "unauthorized" });
    await app.close();
  });
});

describe("本番の設定では、偽の認証を使えない", () => {
  it("偽の認証の部品を、本番の設定で作れない", () => {
    expect(() => createFakeAuth("production")).toThrow(/本番/);
  });

  it("偽の認証の部品を、本番の設定のアプリに渡せない", async () => {
    const config = loadConfig(productionEnv);
    await expect(buildApp({ config, db: unusedDb, auth: createFakeAuth("development") })).rejects.toThrow(/本番/);
  });

  it("本番の設定でも、AUTH_MODE=fake の設定自体が通らない", () => {
    expect(() => loadConfig({ ...productionEnv, AUTH_MODE: "fake" })).toThrow(/AUTH_MODE/);
  });

  it("本番の設定では、偽のヘッダーを付けても、認証が必要な経路に入れない", async () => {
    const config = loadConfig(productionEnv);
    const app = await buildApp({ config, db: unusedDb, auth: createAuthProvider(config, unusedDb), now: () => NOW });
    const response = await app.inject({
      method: "GET",
      url: "/api/whoami",
      headers: { [DEV_USER_HEADER]: DEFAULT_DEV_USER_ID },
    });
    expect(response.statusCode).toBe(401);
    expect((await app.inject({ method: "GET", url: "/api/health" })).statusCode).toBe(200);
    await app.close();
  });
});

describe("記録に出さないもの", () => {
  it("クッキー、認証ヘッダー、問い合わせの値を、記録に残さない", async () => {
    const lines: string[] = [];
    const config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "info" });
    const app = await buildApp({
      config,
      db: unusedDb,
      auth: createAuthProvider(config, unusedDb),
      logStream: { write: (message) => void lines.push(message) },
    });
    await app.inject({
      method: "GET",
      url: "/api/health?code=QUERY_SECRET&state=STATE_SECRET",
      headers: { cookie: "session=COOKIE_SECRET", authorization: "Bearer TOKEN_SECRET" },
    });
    await app.close();

    const logged = lines.join("");
    expect(logged).toContain("/api/health");
    expect(logged).not.toMatch(/QUERY_SECRET|STATE_SECRET|COOKIE_SECRET|TOKEN_SECRET/);
  });
});

describe("@aurora/contracts", () => {
  it("命令を1つ、検査できる", () => {
    const ok = CommandEnvelope.safeParse({
      commandId: "00000000-0000-4000-8000-000000000020",
      command: { type: "talk", agentId: "00000000-0000-4000-8000-000000000021", text: "こんにちは" },
    });
    expect(ok.success).toBe(true);

    const empty = CommandEnvelope.safeParse({
      commandId: "00000000-0000-4000-8000-000000000020",
      command: { type: "talk", agentId: "00000000-0000-4000-8000-000000000021", text: "" },
    });
    expect(empty.success).toBe(false);
  });
});

describe("エラーの記録に、利用者の値を残さない（T-028）", () => {
  it("データベースのエラーの detail（メールアドレスなど）を記録しない。種類と番号は残す", async () => {
    const lines: string[] = [];
    const config = loadConfig({ NODE_ENV: "test", LOG_LEVEL: "info" });
    const app = await buildApp({
      config,
      db: unusedDb,
      auth: createAuthProvider(config, unusedDb),
      logStream: { write: (message) => void lines.push(message) },
    });
    app.get("/api/test-boom", async () => {
      throw Object.assign(new Error('duplicate key value violates unique constraint "users_email_key"'), {
        code: "23505",
        detail: "Key (email)=(someone@example.test) already exists.",
        parameters: ["someone@example.test"],
      });
    });
    const response = await app.inject({ method: "GET", url: "/api/test-boom" });
    await app.close();

    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({ ok: false, code: "internal" });
    expect(response.body).not.toContain("someone@example.test");
    const logged = lines.join("");
    expect(logged).toContain("23505");
    expect(logged).toContain("users_email_key");
    expect(logged).not.toContain("someone@example.test");
  });

  it("Error でないものは、種類だけを記録する", () => {
    expect(serializeError("secret-string")).toEqual({ type: "string", message: "", stack: "" });
    expect(serializeError({ password: "x" })).toEqual({ type: "object", message: "", stack: "" });
  });
});
