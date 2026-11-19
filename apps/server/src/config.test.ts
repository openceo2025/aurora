import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config.ts";

const secret = "s".repeat(40);
const production = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://aurora:pw@db.example.test/aurora",
  SESSION_SECRET: secret,
  PUBLIC_ORIGIN: "https://aurora.example.test",
  AUTH_MODE: "google",
  GOOGLE_CLIENT_ID: "client.example",
  GOOGLE_CLIENT_SECRET: "fake-client-secret",
  CONSENT_VERSION: "trial-1",
  PROCESSING_COUNTRIES: "米国",
} as const;

function failure(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("設定が通ってしまった");
}

describe("loadConfig", () => {
  it("開発の既定：自分のPCだけで待ち受け、偽の認証、ファイルの埋め込みDB、起動時に移行", () => {
    const config = loadConfig({}, { randomSecret: () => "random-dev-secret" });
    expect(config).toMatchObject({
      env: "development",
      host: "127.0.0.1",
      port: 4310,
      authMode: "fake",
      sessionSecret: "random-dev-secret",
      publicOrigin: "http://localhost:5273",
      logLevel: "info",
      migrateOnStart: true,
    });
    expect(config.database.kind).toBe("pglite");
    expect(config.database.kind === "pglite" && config.database.dir).toMatch(/pglite$/);
  });

  it("試験の既定：メモリの埋め込みDB、ログは出さない", () => {
    const config = loadConfig({ NODE_ENV: "test" });
    expect(config.database).toEqual({ kind: "pglite", dir: null });
    expect(config.logLevel).toBe("silent");
  });

  it("本番：必要なものがそろえば通る。起動時の移行はしない", () => {
    const config = loadConfig(production);
    expect(config).toMatchObject({
      env: "production",
      authMode: "google",
      sessionSecret: secret,
      publicOrigin: "https://aurora.example.test",
      migrateOnStart: false,
    });
    expect(config.database).toEqual({ kind: "pg", url: production.DATABASE_URL });
  });

  it("Google モードに必要な設定を値なしで案内する", () => {
    const error = failure({ AUTH_MODE: "google", PUBLIC_ORIGIN: "http://192.168.0.12:5273" });
    expect(error.problems.map(({ name }) => name).sort()).toEqual([
      "CONSENT_VERSION",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "PROCESSING_COUNTRIES",
      "PUBLIC_ORIGIN",
    ]);
  });

  it("同じ版でも、処理国が変わると別の同意になる", () => {
    const one = loadConfig({ CONSENT_VERSION: "trial-1", PROCESSING_COUNTRIES: "米国, 日本" }).consent;
    const reordered = loadConfig({ CONSENT_VERSION: "trial-1", PROCESSING_COUNTRIES: "日本, 米国, 米国" }).consent;
    const different = loadConfig({ CONSENT_VERSION: "trial-1", PROCESSING_COUNTRIES: "米国" }).consent;
    expect(one).toEqual(reordered);
    expect(one.version).not.toBe(different.version);
  });

  it("空の値は、設定していないものとして扱う", () => {
    const config = loadConfig({ PORT: "", HOST: "", DATABASE_URL: "" });
    expect(config.port).toBe(4310);
    expect(config.database.kind).toBe("pglite");
  });

  it("本番で足りないものは、名前だけを挙げて止まる", () => {
    const error = failure({ NODE_ENV: "production" });
    expect(error.problems.map((problem) => problem.name).sort()).toEqual(
      ["AUTH_MODE", "DATABASE_URL", "PUBLIC_ORIGIN", "SESSION_SECRET"].sort(),
    );
    expect(error.message).toContain("値は表示しません");
  });

  it("本番では、偽の認証を使えない", () => {
    const error = failure({ ...production, AUTH_MODE: "fake" });
    expect(error.problems).toEqual([{ name: "AUTH_MODE", reason: expect.stringContaining("偽の認証") }]);
  });

  it("エラーに、設定した値は出ない", () => {
    const error = failure({
      NODE_ENV: "production",
      DATABASE_URL: "mysql://user:PASSWORD_MARKER@host/db",
      SESSION_SECRET: "SHORT_SECRET_MARKER",
      PUBLIC_ORIGIN: "not a url MARKER",
      PORT: "PORT_MARKER",
      AUTH_MODE: "AUTH_MARKER",
    });
    expect(error.problems.map((problem) => problem.name)).toEqual(
      expect.arrayContaining(["DATABASE_URL", "SESSION_SECRET", "PUBLIC_ORIGIN", "PORT", "AUTH_MODE"]),
    );
    expect(error.message).not.toMatch(/MARKER/);
    expect(error.message).not.toContain("user:");
  });

  it("使える値の一覧は出す（秘密ではないため）", () => {
    const error = failure({ AUTH_MODE: "nope" });
    expect(error.message).toContain("fake");
    expect(error.message).toContain("google");
    expect(error.message).not.toContain("nope");
  });

  it("PUBLIC_ORIGIN に道筋を付けられない", () => {
    const error = failure({ ...production, PUBLIC_ORIGIN: "https://aurora.example.test/app" });
    expect(error.problems.map((problem) => problem.name)).toEqual(["PUBLIC_ORIGIN"]);
  });

  it("PORT の範囲を検査する", () => {
    expect(failure({ PORT: "70000" }).problems.map((problem) => problem.name)).toEqual(["PORT"]);
    expect(loadConfig({ PORT: "8080" }).port).toBe(8080);
  });
});

describe("PUBLIC_ORIGIN の形（T-028）", () => {
  it("http か https だけ", () => {
    const error = failure({ PUBLIC_ORIGIN: "ftp://files.example.test" });
    expect(error.problems).toEqual([{ name: "PUBLIC_ORIGIN", reason: expect.stringContaining("https://") }]);
  });

  it("本番は https だけ", () => {
    const error = failure({ ...production, PUBLIC_ORIGIN: "http://aurora.example.test" });
    expect(error.problems).toEqual([{ name: "PUBLIC_ORIGIN", reason: expect.stringContaining("本番") }]);
  });

  it("開発は http でよい", () => {
    expect(loadConfig({ PUBLIC_ORIGIN: "http://192.168.0.12:5273" }).publicOrigin).toBe("http://192.168.0.12:5273");
  });
});
