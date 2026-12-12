import { fileURLToPath } from "node:url";
import { createContext, runInContext } from "node:vm";
import { StaffPageMessage, StaffWorkId, UserId, staffKeptLimit, type StaffKept } from "@aurora/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { isolatedPage, registerStaffFiles } from "./files.ts";

// アプリに書いたことを残す（T-119）：本人だけが書けて消せること、上限、版が変わっても残ること、枠の中の入れ物。

const alice = UserId.parse("aaaaaaaa-0000-4000-8000-0000000000a1");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-0000000000b2");
const work = StaffWorkId.parse("3b3b3b3b-0000-4000-8000-000000000001");
const other = StaffWorkId.parse("3b3b3b3b-0000-4000-8000-000000000002");
const phone = "5c5c5c5c-0000-4000-8000-000000000001";
const laptop = "5c5c5c5c-0000-4000-8000-000000000002";
const at = "2026-12-12T03:00:00.000Z";
/** スクリプトや属性を切ってしまいそうな字と、ふつうの入れ物では持てない鍵。 */
const awkward: StaffKept = [
  ["items", "</script><script>outside()</script> <!-- \" ' & &quot; \\ $&  "],
  ["__proto__", "鍵"],
  ["", "\u0000\r\n\ud800"],
];

/** 配られたページの、社員のコードより先に動く部分を、ブラウザの代わりに動かす。 */
function openBox(html: string) {
  const value = /data-page="([^"]*)"/.exec(html)?.[1] ?? "";
  const inner = value.replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  const code = /^<!doctype html><script>([\s\S]*?)<\/script>/.exec(inner)?.[1] ?? "";
  const sent: unknown[] = [];
  const listeners: Record<string, ((event: unknown) => void)[]> = {};
  const context: Record<string, unknown> = {
    parent: { postMessage: (data: unknown) => sent.push(structuredClone(data)) },
    document: { currentScript: { remove: () => undefined } },
    addEventListener: (type: string, listener: (event: unknown) => void) => (listeners[type] ??= []).push(listener),
    HTMLElement: class {},
    Element: class {},
    ErrorEvent: Object,
    DOMException,
    setTimeout,
    queueMicrotask,
  };
  context.window = context;
  createContext(context);
  runInContext(code, context);
  return {
    run: (script: string): unknown => runInContext(script, context),
    sent,
    emit: (type: string, event: object) => listeners[type]?.forEach((listener) => listener(event)),
  };
}

describe("アプリに書いたことを残す（T-119）", () => {
  let db: Db;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    db = await createPgliteDb();
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    for (const [index, id] of [alice, bob].entries()) {
      await db.query("insert into users (id, google_sub, display_name, created_at) values ($1, $2, $3, $4)", [
        id,
        `kept-${index}`,
        `試用${index}`,
        at,
      ]);
    }
    for (const id of [work, other]) {
      await db.query(
        "insert into staff_works (user_id, id, company_id, title, created_at, updated_at) values ($1, $2, 'studio', 'リスト', $3, $3)",
        [alice, id, at],
      );
      for (const version of [1, 2]) {
        await db.query(
          "insert into staff_files (user_id, work_id, path, version, content, run_id, created_at) values ($1, $2, 'アプリ.html', $3, '<p>リスト</p>', null, $4)",
          [alice, id, version, at],
        );
      }
    }
    app = await buildApp({ config: loadConfig({ NODE_ENV: "test" }), db, auth: createFakeAuth("test") });
    registerStaffFiles(app, db);
  });
  afterAll(async () => {
    await app.close();
    await db.close();
  });
  beforeEach(async () => {
    await db.query("delete from staff_storage");
  });

  const save = async (entries: unknown, { user = alice, id = work, opening = phone, seq = 1 } = {}) =>
    (
      await app.inject({
        method: "PUT",
        url: `/api/staff/works/${id}/kept`,
        headers: { [DEV_USER_HEADER]: user },
        payload: { opening, seq, entries },
      })
    ).statusCode;
  const erase = async (user: string = alice, id: string = work) =>
    (
      await app.inject({
        method: "DELETE",
        url: `/api/staff/works/${id}/kept`,
        headers: { [DEV_USER_HEADER]: user },
      })
    ).statusCode;
  /** 開いたページの localStorage に、はじめから入っているもの。 */
  const opened = async (id: string = work, v = 2) => {
    const url = `/api/staff/works/${id}/page?path=${encodeURIComponent("アプリ.html")}&v=${v}`;
    const page = await app.inject({ url, headers: { [DEV_USER_HEADER]: alice } });
    const text = openBox(page.body).run(
      "JSON.stringify(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))",
    );
    return JSON.parse(String(text)) as unknown;
  };

  it("書いたことは、次に開くときに渡す。版が変わっても同じで、ほかの作品には入らない", async () => {
    expect(await opened()).toEqual([]);
    expect(await save([["items", "牛乳"]])).toBe(204);
    expect(await opened(work, 1)).toEqual([["items", "牛乳"]]);
    expect(await opened(work, 2)).toEqual([["items", "牛乳"]]);
    expect(await opened(other)).toEqual([]);
  });

  it("後から届いたものが残る。同じ画面からの、順番の古いものと再送では戻らない", async () => {
    await save([["items", "1"]], { seq: 1 });
    await save([["items", "3"]], { seq: 3 });
    expect(await save([["items", "2"]], { seq: 2 })).toBe(204);
    expect(await opened()).toEqual([["items", "3"]]);
    await save([["items", "別の端末"]], { opening: laptop, seq: 1 });
    expect(await opened()).toEqual([["items", "別の端末"]]);
  });

  it("本人だけが書けて、消せる", async () => {
    await save([["items", "牛乳"]]);
    expect(await save([["items", "書き換え"]], { user: bob })).toBe(404);
    expect(await erase(bob)).toBe(404);
    expect(await opened()).toEqual([["items", "牛乳"]]);
    expect(await erase()).toBe(204);
    expect(await opened()).toEqual([]);

    const outside = await buildApp({
      config: loadConfig({ NODE_ENV: "test" }),
      db,
      auth: { mode: "fake", authenticate: async () => null },
    });
    registerStaffFiles(outside, db);
    const url = `/api/staff/works/${work}/kept`;
    expect((await outside.inject({ method: "PUT", url, payload: {} })).statusCode).toBe(401);
    expect((await outside.inject({ method: "DELETE", url })).statusCode).toBe(401);
    await outside.close();
  });

  it("本番の認証では、Aurora の画面の場所から来た要求だけを受ける", async () => {
    const guarded = await buildApp({ config: loadConfig({ NODE_ENV: "test" }), db, auth: createFakeAuth("test") });
    registerStaffFiles(guarded, db, { writeOrigin: "https://aurora.example" });
    const put = async (origin: string) =>
      (
        await guarded.inject({
          method: "PUT",
          url: `/api/staff/works/${work}/kept`,
          headers: { [DEV_USER_HEADER]: alice, origin },
          payload: { opening: phone, seq: 1, entries: [] },
        })
      ).statusCode;
    expect([await put("null"), await put("https://aurora.example")]).toEqual([403, 204]);
    await guarded.close();
  });

  it("合計20万字まで。超えた中身と形の合わない中身は断り、前の中身を残す", async () => {
    const full: StaffKept = [["あ", "い".repeat(staffKeptLimit - 1)]];
    expect(await save(full)).toBe(204);
    for (const wrong of [[["ああ", "い".repeat(staffKeptLimit - 1)]], { items: "1" }, [["a", 1]], [["a"]]]) {
      expect(await save(wrong, { seq: 2 })).toBe(400);
    }
    expect(await opened()).toEqual(full);
  });

  it("値に </script> や引用符、ふつうでない字があっても、壊れずにそのまま戻る", async () => {
    expect(await save(awkward)).toBe(204);
    expect(await opened()).toEqual(awkward);
    expect(isolatedPage("<p>リスト</p>", awkward).match(/<script>/g)).toHaveLength(
      isolatedPage("<p>リスト</p>").match(/<script>/g)?.length ?? 0,
    );
  });
});

describe("枠の中の localStorage（T-119）", () => {
  const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

  it("変わったら、その処理の終わりに、いまの全部を渡す。続けて変わったら、まとめて渡す", async () => {
    const { run, sent } = openBox(isolatedPage("", [["best", "3"]]));
    run('localStorage.setItem("a", 1); localStorage.b = "2"; localStorage.removeItem("best"); sessionStorage.c = 3');
    await settle();
    expect(sent).toEqual([
      {
        kind: "kept",
        entries: [
          ["a", "1"],
          ["b", "2"],
        ],
      },
    ]);
    run('localStorage.setItem("a", "1"); localStorage.removeItem("ない")');
    await settle(150);
    expect(sent).toHaveLength(1);
    run("for (let i = 0; i < 50; i++) localStorage.a = i");
    await settle();
    run("localStorage.clear()");
    await settle(150);
    expect(
      sent.map((one) => {
        const message = StaffPageMessage.parse(one);
        return message.kind === "kept" ? message.entries : message;
      }),
    ).toEqual([
      [
        ["a", "1"],
        ["b", "2"],
      ],
      [
        ["a", "49"],
        ["b", "2"],
      ],
      [],
    ]);
  });

  it("上限を超えたら、ふつうのブラウザと同じエラーにして、前の中身を残す", async () => {
    const { run, sent } = openBox(isolatedPage("", [["a", "前"]]));
    const attempt = (script: string) => run(`try { ${script}; "ok" } catch (error) { error.name }`);
    expect(attempt(`localStorage.setItem("a", "x".repeat(${staffKeptLimit}))`)).toBe("QuotaExceededError");
    expect(attempt(`localStorage.a = "x".repeat(${staffKeptLimit})`)).toBe("QuotaExceededError");
    await settle();
    expect([run("localStorage.a"), sent]).toEqual(["前", []]);
    // ちょうどまでは入り、減らせば、また入る。
    expect(attempt(`localStorage.setItem("a", "x".repeat(${staffKeptLimit - 1}))`)).toBe("ok");
    expect(attempt('localStorage.setItem("b", "")')).toBe("QuotaExceededError");
    expect(attempt('localStorage.setItem("a", ""); localStorage.setItem("b", "1")')).toBe("ok");
  });
});

describe("枠の中のエラーと、試しの枠（T-103）", () => {
  it("エラーを、社員のファイルの行で渡す。同じ文は1回、5つまで。困らない知らせは渡さない", () => {
    const html = isolatedPage("<p>1行目</p>\n<script>\nstars();\n</script>");
    const inner = /data-page="([^"]*)"/.exec(html)?.[1] ?? "";
    // 枠の中の、社員のファイルの3行目。
    const lineno = inner.split("\n").findIndex((row) => row === "stars();") + 1;
    const { sent, emit } = openBox(html);
    const fail = (message: string, more: object = {}) => {
      const filename = "about:srcdoc";
      emit("error", { message, filename, lineno, error: new Error(message), ...more });
    };
    fail("Uncaught ReferenceError: stars is not defined");
    fail("Uncaught ReferenceError: stars is not defined");
    fail("ResizeObserver loop completed with undelivered notifications.");
    expect(sent).toEqual([{ kind: "error", error: { message: "ReferenceError: stars is not defined", line: 3 } }]);
    for (let index = 0; index < 9; index++) fail(`Uncaught Error: ${index}${"x".repeat(400)}`, { filename: "" });
    expect(sent).toHaveLength(5);
    for (const one of sent) expect(StaffPageMessage.safeParse(one).success).toBe(true);
  });

  it("試しの枠に書いたことは、外へ渡さない", async () => {
    const { run, sent } = openBox(isolatedPage("", [["best", "3"]], true));
    expect(run('localStorage.setItem("best", "9"); localStorage.best')).toBe("9");
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(sent).toEqual([{ kind: "running" }]);
  });
});
