import { fileURLToPath } from "node:url";
import { AgentId, HomeView, LineId, UserId, WorldView } from "@aurora/contracts";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations, type Migration } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { createDeltaHub } from "../events/delta.ts";
import { appendEvent, lastSeq } from "../events/store.ts";

const a = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
const b = UserId.parse("bbbbbbbb-0000-4000-8000-000000000002");
const unaccepted = UserId.parse("cccccccc-0000-4000-8000-000000000003");
const agentA = AgentId.parse("dddddddd-0000-4000-8000-000000000001");
const agentB = AgentId.parse("dddddddd-0000-4000-8000-000000000002");
const lineId = LineId.parse("eeeeeeee-0000-4000-8000-000000000001");
const at = "2026-11-18T04:00:00.000Z";

function home(agentId: AgentId) {
  return HomeView.parse({
    id: "11111111-0000-4000-8000-000000000001",
    front: "oshi",
    leadAgentId: agentId,
    agents: [
      {
        id: agentId,
        role: "oshi",
        name: "つくり手",
        callName: "あなた",
        look: { kind: "catalogue", id: "m001" },
        personality: { kind: "catalogue", id: "calm" },
        agencyId: "house",
        activity: "idle",
        emotion: "neutral",
        intensity: 1,
        skills: [],
        gallery: [],
      },
    ],
    projects: [],
    questions: [],
    works: [],
    primitives: [],
    recipes: [],
    items: [],
    milestones: [],
    dailyAuto: false,
  });
}

async function connection(base: string, user: UserId, after?: number, lastId?: number) {
  const controller = new AbortController();
  const response = await fetch(base + "/api/stream" + (after === undefined ? "" : "?after=" + after), {
    headers: { [DEV_USER_HEADER]: user, ...(lastId === undefined ? {} : { "Last-Event-ID": String(lastId) }) },
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(7000)]),
  });
  const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return {
    response,
    close() {
      controller.abort();
    },
    async frame() {
      if (!reader) throw new Error("配信本文がありません。");
      while (true) {
        const split = buffer.indexOf("\n\n");
        if (split !== -1) {
          const item = buffer.slice(0, split);
          buffer = buffer.slice(split + 2);
          if (!item.startsWith(":")) return item;
        } else {
          const next = await reader.read();
          if (next.done) throw new Error("配信が切れました。");
          buffer += next.value;
        }
      }
    },
  };
}

describe("画面とサーバーの通り道", () => {
  let db: Db;
  let app: FastifyInstance;
  let migrations: Migration[];
  let delta: ReturnType<typeof createDeltaHub>;
  let base: string;

  beforeAll(async () => {
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
    delta = createDeltaHub();
    app = await buildApp({
      config: loadConfig({ NODE_ENV: "test" }),
      db,
      auth: createFakeAuth("test"),
      now: () => new Date(at),
      game: {
        delta,
        pollMs: 20,
        async projection(_tx, userId) {
          return {
            profile: { userId, displayName: "", monthlySpendCapYen: 0, accepted: userId !== unaccepted },
            homes: [home(userId === a ? agentA : agentB)],
          };
        },
      },
    });
    base = await app.listen({ host: "127.0.0.1", port: 0 });
  });
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
  });
  afterAll(async () => {
    await app?.close();
    await db?.close();
  });

  function post(userId: UserId, commandId: string, callName: string, agentId?: AgentId) {
    return app.inject({
      method: "POST",
      url: "/api/command",
      headers: { [DEV_USER_HEADER]: userId },
      payload: { commandId, command: { type: "profile.set_call_name", callName, agentId } },
    });
  }

  async function view(userId: UserId) {
    const response = await app.inject({ method: "GET", url: "/api/view", headers: { [DEV_USER_HEADER]: userId } });
    expect(response.statusCode).toBe(200);
    return WorldView.parse(response.json());
  }

  it("再送・同時送信は結果を共有し、違う内容のキー再利用は断る", async () => {
    const key = "11111111-0000-4000-8000-000000000011";
    const [first, second] = await Promise.all([post(a, key, "社長", agentA), post(a, key, "社長", agentA)]);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual(second.json());
    expect((await post(a, key, "別の名前", agentA)).statusCode).toBe(400);
    expect((await view(a)).homes[0]?.agents[0]?.callName).toBe("社長");
    expect((await view(a)).lastSeq).toBe(1);
    expect((await view(b)).homes[0]?.agents[0]?.callName).toBe("あなた");
    expect(await lastSeq(db, b)).toBe(0);
    expect((await post(a, "11111111-0000-4000-8000-000000000012", "みんな")).statusCode).toBe(200);
    expect((await view(a)).homes[0]?.agents[0]?.callName).toBe("みんな");
  });

  it("入力を先に検査し、認証・同意・対象の持ち主それぞれで拒否する", async () => {
    const key = "11111111-0000-4000-8000-000000000011";
    const denied = await post(a, key, "社長", agentB);
    expect(denied.statusCode).toBe(404);
    expect(denied.json()).toMatchObject({ code: "not_found" });
    expect((await post(unaccepted, key, "社長", agentB)).statusCode).toBe(403);
    const invalid = await app.inject({
      method: "POST",
      url: "/api/command",
      headers: { [DEV_USER_HEADER]: "bad" },
      payload: {},
    });
    expect(invalid.statusCode).toBe(400);
    for (const url of ["/api/view", "/api/stream"]) {
      expect((await app.inject({ method: "GET", url, headers: { [DEV_USER_HEADER]: "bad" } })).statusCode).toBe(401);
    }
    expect(await lastSeq(db, a)).toBe(0);
  });

  it("同じトランザクションが失敗したら番号も戻し、利用者ごとに順番を振る", async () => {
    await expect(
      db.transaction(async (tx) => {
        await appendEvent(tx, a, at, { type: "notice", text: "取消", level: "info" });
        throw new Error("取消");
      }),
    ).rejects.toThrow("取消");
    const append = (user: UserId) =>
      db.transaction((tx) => appendEvent(tx, user, at, { type: "notice", text: "完了", level: "info" }));
    const [one, two, other] = await Promise.all([append(a), append(a), append(b)]);
    expect([one.seq, two.seq].sort()).toEqual([1, 2]);
    expect(other.seq).toBe(1);
  });

  it("実際のSSEで切断の続きを送り、利用者を分離し、deltaを保存しない", async () => {
    const append = (user: UserId, text: string) =>
      db.transaction((tx) => appendEvent(tx, user, at, { type: "notice", text, level: "info" }));
    await append(a, "Aliceの最初");
    await append(b, "Bobだけ");
    const first = await connection(base, a, 0);
    try {
      expect(first.response.headers.get("content-type")).toContain("text/event-stream");
      expect(await first.frame()).toContain("Aliceの最初");
    } finally {
      first.close();
    }
    await append(a, "Aliceの続き");
    const resumed = await connection(base, a, 0, 1);
    try {
      const frame = await resumed.frame();
      expect(frame).toMatch(/^id: 2\n/);
      expect(frame).toContain("Aliceの続き");
      expect(frame).not.toContain("Bobだけ");
      delta.publish(b, { agentId: agentB, lineId, text: "別利用者" });
      delta.publish(a, { agentId: agentA, lineId, text: "差分だけ" });
      expect(await resumed.frame()).toMatch(/^event: delta\ndata: .*差分だけ/);
      expect(await lastSeq(db, a)).toBe(2);
      expect(await lastSeq(db, b)).toBe(1);
    } finally {
      resumed.close();
    }
    expect(
      (await app.inject({ method: "GET", url: "/api/stream?after=-1", headers: { [DEV_USER_HEADER]: a } })).statusCode,
    ).toBe(400);
  });
});
