import { fileURLToPath } from "node:url";
import { StaffWorkId, UserId, staffPageSandbox } from "@aurora/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { isolatedPage, pageIsolation, registerStaffFiles } from "./files.ts";

// できたものを開く（T-101）：本人だけが読めること、パスの決まり、隔離の応答。

const alice = UserId.parse("aaaaaaaa-0000-4000-8000-0000000000a1");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-0000000000b2");
const work = StaffWorkId.parse("3b3b3b3b-0000-4000-8000-000000000001");
const at = "2026-12-12T03:00:00.000Z";
const game = '<!doctype html><title>星 & "月"</title><script>const a = 1 && 2;</script>';

describe("できたものを開く（T-101）", () => {
  let db: Db;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    db = await createPgliteDb();
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    for (const [index, id] of [alice, bob].entries()) {
      await db.query("insert into users (id, google_sub, display_name, created_at) values ($1, $2, $3, $4)", [
        id,
        `files-${index}`,
        `試用${index}`,
        at,
      ]);
    }
    await db.query(
      "insert into staff_works (user_id, id, company_id, title, created_at, updated_at) values ($1, $2, 'studio', '星', $3, $3)",
      [alice, work, at],
    );
    for (const [path, version, content] of [
      ["ゲーム.html", 1, "<p>前の版</p>"],
      ["ゲーム.html", 2, game],
      ["案内/朝市's メモ.md", 1, "# 朝市\n<script>1</script>"],
    ] as const) {
      await db.query(
        "insert into staff_files (user_id, work_id, path, version, content, run_id, created_at) values ($1, $2, $3, $4, $5, null, $6)",
        [alice, work, path, version, content, at],
      );
    }
    app = await buildApp({ config: loadConfig({ NODE_ENV: "test" }), db, auth: createFakeAuth("test") });
    registerStaffFiles(app, db);
  });
  afterAll(async () => {
    await app.close();
    await db.close();
  });

  const get = (kind: "file" | "page", query: Record<string, string>, user: string = alice, id: string = work) =>
    app.inject({
      url: `/api/staff/works/${id}/${kind}?${new URLSearchParams(query)}`,
      headers: { [DEV_USER_HEADER]: user },
    });

  it("本人は、最新の版と、選んだ版の中身を読める。文字のまま返し、動かさない", async () => {
    const latest = await get("file", { path: "ゲーム.html" });
    expect(latest.statusCode).toBe(200);
    expect(latest.body).toBe(game);
    expect(latest.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(latest.headers["x-content-type-options"]).toBe("nosniff");
    expect(latest.headers["cache-control"]).toBe("private, no-store");
    expect(latest.headers["content-security-policy"]).toMatch(/sandbox$/);
    expect((await get("file", { path: "ゲーム.html", v: "1" })).body).toBe("<p>前の版</p>");
    expect((await get("file", { path: "ゲーム.html", v: "3" })).statusCode).toBe(404);
  });

  it("端末に保存するときは、元の中身のまま、ファイルの名前を付けて返す", async () => {
    const saved = await get("file", { path: "案内/朝市's メモ.md", download: "1" });
    expect(saved.body).toBe("# 朝市\n<script>1</script>");
    expect(saved.headers["content-type"]).toBe("application/octet-stream");
    const name = /^attachment; filename\*=UTF-8''(.+)$/.exec(String(saved.headers["content-disposition"]))?.[1] ?? "";
    expect(name).not.toContain("'");
    expect(decodeURIComponent(name)).toBe("朝市's メモ.md");
  });

  it("ほかの利用者には、あることも知らせない。ログインしていなければ読めない", async () => {
    for (const kind of ["file", "page"] as const) {
      const foreign = await get(kind, { path: "ゲーム.html" }, bob);
      const missing = await get(kind, { path: "ない.html" });
      expect([foreign.statusCode, foreign.body]).toEqual([404, missing.body]);
    }
    const outside = await buildApp({
      config: loadConfig({ NODE_ENV: "test" }),
      db,
      auth: { mode: "fake", authenticate: async () => null },
    });
    try {
      registerStaffFiles(outside, db);
      const url = `/api/staff/works/${work}/page?path=${encodeURIComponent("ゲーム.html")}`;
      expect((await outside.inject({ url })).statusCode).toBe(401);
    } finally {
      await outside.close();
    }
  });

  it("パスの決まりに合わないもの・作品の番号でないもの・ページでないものは、開かない", async () => {
    for (const path of ["../ゲーム.html", "/ゲーム.html", "案内//a.md", "a\\b.html", "", "a/b/c/d/e.html"]) {
      expect((await get("file", { path })).statusCode).toBe(404);
      expect((await get("page", { path })).statusCode).toBe(404);
    }
    expect((await get("file", {})).statusCode).toBe(404);
    expect((await get("file", { path: "ゲーム.html", v: "0" })).statusCode).toBe(404);
    expect((await get("file", { path: "ゲーム.html" }, alice, "x")).statusCode).toBe(404);
    expect((await get("page", { path: "案内/朝市's メモ.md" })).statusCode).toBe(404);
  });

  it("ページは、本体から切り離し、外との通信を止める応答で返す", async () => {
    const page = await get("page", { path: "ゲーム.html" });
    expect(page.statusCode).toBe(200);
    expect(page.headers["content-type"]).toBe("text/html; charset=utf-8");
    expect(page.headers["content-security-policy"]).toBe(pageIsolation);
    expect(page.headers["referrer-policy"]).toBe("no-referrer");
    const policy = new Map(
      pageIsolation.split("; ").map((line): [string, string] => {
        const [name = "", ...values] = line.split(" ");
        return [name, values.join(" ")];
      }),
    );
    for (const closed of ["default-src", "connect-src", "frame-src", "base-uri", "form-action"]) {
      expect(policy.get(closed)).toBe("'none'");
    }
    // 枠に入れずに直接開いても、同じ隔離になる。
    expect(policy.get("sandbox")).toBe(staffPageSandbox);
    expect(pageIsolation).not.toContain("allow-same-origin");
    // 外の場所を許す書き方（* や https:）は、どこにもない。
    expect(pageIsolation).not.toMatch(/\*|https?:/);
  });

  it("社員のファイルは、外枠の中の枠だけに入れ、外枠の文には混ざらない", () => {
    const page = isolatedPage('"></iframe><script>outside()</script>&quot;');
    expect(page.match(/<iframe /g)).toHaveLength(1);
    expect(page).toContain(`<iframe title="作品" sandbox="${staffPageSandbox}" data-page="`);
    const value = /data-page="([^"]*)"/.exec(page)?.[1] ?? "";
    expect(value.replaceAll("&quot;", '"').replaceAll("&amp;", "&")).toMatch(
      /"><\/iframe><script>outside\(\)<\/script>&quot;$/,
    );
    expect(page.replace(value, "")).not.toContain("outside()");
  });

  it("指で滑らせても、ブラウザの「戻る」や読み直しが働かないように、外枠の html で止める", () => {
    expect(isolatedPage("<p>ゲーム</p>")).toMatch(/<style>[^<]*html\{[^}]*overscroll-behavior:none/);
  });

  it("試しの枠（T-103）も、同じ隔離で返し、本人だけが開ける", async () => {
    const page = await get("page", { path: "ゲーム.html", trial: "1" });
    expect(page.statusCode).toBe(200);
    expect(page.headers["content-security-policy"]).toBe(pageIsolation);
    expect(page.body).toContain("kind: &quot;tried&quot;");
    expect((await get("page", { path: "ゲーム.html" })).body).not.toContain("kind: &quot;tried&quot;");
    expect((await get("page", { path: "ゲーム.html", trial: "1" }, bob)).statusCode).toBe(404);
  });
});
