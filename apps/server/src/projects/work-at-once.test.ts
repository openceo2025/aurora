import { WorldView } from "@aurora/contracts";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DEV_USER_ID, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { staffRunLimit } from "../staff/commands.ts";
import { loadLocalLive, prepareLocalLive } from "./local-live.ts";
import { buildLocalStory } from "./local-preview.ts";
import { startWorkers } from "./story-runtime.ts";

const local = loadConfig({});
const env = {
  AURORA_LOCAL_STORY: "1",
  AURORA_LOCAL_LIVE: "1",
  TEXT_HOUSE_API_KEY: "fake-key",
  TEXT_HOUSE_MODEL: "zai-org/GLM-5.3-Flash",
};

/** 偽の DeepInfra の返事。道具を呼ぶか、報告だけ。 */
function sse(reply: { text?: string; call?: { name: string; args: object } }) {
  const packet = {
    choices: [
      {
        delta: {
          content: reply.text,
          tool_calls: reply.call && [
            {
              index: 0,
              id: "call_0",
              function: { name: reply.call.name, arguments: JSON.stringify(reply.call.args) },
            },
          ],
        },
        finish_reason: reply.call ? "tool_calls" : "stop",
      },
    ],
    usage: { prompt_tokens: 1000, completion_tokens: 200 },
  };
  return new Response(`data: ${JSON.stringify(packet)}\n\ndata: [DONE]\n\n`);
}

/** 頼みの言葉ごとに、文書を1つ書いて報告する偽の社員。`hold` にある頼みは、手で放すまで返事をしない。 */
function slowStaff(hold: Set<string>) {
  const waiting = new Map<string, PromiseWithResolvers<void>>();
  let inFlight = 0;
  let most = 0;
  const request = vi.fn<typeof fetch>(async (_url, options) => {
    const body = JSON.parse(String(options?.body)) as { messages: { role: string; content?: string }[] };
    const ask = [...hold].find((word) => JSON.stringify(body.messages).includes(word));
    inFlight++;
    most = Math.max(most, inFlight);
    try {
      if (ask) {
        const gate = waiting.get(ask) ?? Promise.withResolvers<void>();
        waiting.set(ask, gate);
        await gate.promise;
      }
      const turn = body.messages.filter(({ role }) => role === "assistant").length;
      return turn === 0
        ? sse({ call: { name: "write_file", args: { path: "メモ.md", content: "できた" } } })
        : sse({ text: "できました。" });
    } finally {
      inFlight--;
    }
  });
  return {
    request,
    /** いま返事を待っている数と、これまでで一番多かった数。 */
    get inFlight() {
      return inFlight;
    },
    get most() {
      return most;
    },
    held: (word: string) => waiting.has(word),
    release(word: string) {
      hold.delete(word);
      const gate = waiting.get(word) ?? Promise.withResolvers<void>();
      waiting.set(word, gate);
      gate.resolve();
    },
  };
}

describe("社員がそれぞれ、同時に働く（T-104）", { timeout: 60_000 }, () => {
  let root: string;
  let db: Awaited<ReturnType<typeof createPgliteDb>>;
  let app: Awaited<ReturnType<typeof buildLocalStory>> | undefined;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "aurora-work-at-once-"));
    db = await createPgliteDb();
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
  });
  afterEach(async () => {
    await app?.close();
    app = undefined;
    await db.close();
    await rm(root, { recursive: true });
  });

  async function start(request: typeof fetch) {
    const live = await prepareLocalLive(loadLocalLive(env, local)!, request);
    app = await buildLocalStory({ ...local, logLevel: "silent" }, db, root, { staffDelayMs: 0, live });
    const headers = { origin: local.publicOrigin, [DEV_USER_HEADER]: DEFAULT_DEV_USER_ID };
    const command = async (command: object) =>
      (
        await app!.inject({
          method: "POST",
          url: "/api/command",
          headers,
          payload: { commandId: randomUUID(), command },
        })
      ).json() as { ok: boolean; code?: string; message?: string };
    const view = async () => WorldView.parse((await app!.inject({ url: "/api/view", headers })).json());
    for (const step of [
      { type: "harbour.begin", player: "汐見" },
      { type: "harbour.listen" },
      { type: "harbour.choose", partner: "mio" },
      { type: "harbour.found", name: "汐風制作室" },
    ]) {
      expect(await command(step)).toMatchObject({ ok: true });
    }
    // ほかの会社（社員）を足す。空地の会社は、街に出した作品とコインで建つが、ここでは記録に直接入れる。
    const at = new Date().toISOString();
    for (const [id, agent, face] of [
      ["west", "カイ", "kai"],
      ["quay", "凪", "nagi"],
      ["hill", "蓮", "ren"],
    ]) {
      await db.query(
        `insert into harbour_companies (user_id, id, name, agent, face, tone, created_at, updated_at)
         values ($1, $2, $3, $4, $5, '気さく', $6, $6)`,
        [DEFAULT_DEV_USER_ID, id, `${agent}の会社`, agent, face, at],
      );
    }
    const ask = async (companyId: string, text: string) => {
      const runId = randomUUID();
      const result = await command({ type: "staff.ask", runId, workId: randomUUID(), companyId, text });
      return { runId, result };
    };
    const state = async (runId: string) => (await view()).staff?.runs.find(({ id }) => id === runId)?.state;
    return { ask, state, view };
  }

  it("社員Aの返事を待っているあいだも、社員Bの頼みは道具の実行と報告まで進む", async () => {
    const staff = slowStaff(new Set(["ねこのゲーム"]));
    const { ask, state } = await start(staff.request);
    const a = await ask("studio", "ねこのゲームを作って");
    expect(a.result).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(staff.held("ねこのゲーム")).toBe(true), { timeout: 10_000 });

    const b = await ask("west", "買い物リストを作って");
    expect(b.result).toMatchObject({ ok: true });
    await vi.waitFor(async () => expect(await state(b.runId)).toBe("done"), { timeout: 15_000 });
    expect(await state(a.runId)).toBe("working");

    staff.release("ねこのゲーム");
    await vi.waitFor(async () => expect(await state(a.runId)).toBe("done"), { timeout: 15_000 });
  });

  it(`利用者1人の頼みは${staffRunLimit}つまで同時に進み、次は理由つきで断る。終われば、また頼める`, async () => {
    const words = ["ゲームA", "アプリB", "メモC"];
    const staff = slowStaff(new Set(words));
    const { ask, state } = await start(staff.request);
    const runs = [
      await ask("studio", "ゲームAを作って"),
      await ask("west", "アプリBを作って"),
      await ask("quay", "メモCを作って"),
    ];
    for (const { result } of runs) expect(result).toMatchObject({ ok: true });
    // 3つの呼び出しが、同時に返事を待つ。
    await vi.waitFor(() => expect(staff.inFlight).toBe(3), { timeout: 10_000 });

    const fourth = await ask("hill", "予定Dを整理して");
    expect(fourth.result).toMatchObject({ ok: false, code: "locked" });
    expect(fourth.result.message).toContain(`${staffRunLimit}人まで同時に`);
    // 同じ社員への2つ目は、今までどおり busy。
    expect((await ask("studio", "別のゲームを作って")).result).toMatchObject({ ok: false, code: "busy" });

    staff.release("ゲームA");
    await vi.waitFor(async () => expect(await state(runs[0]!.runId)).toBe("done"), { timeout: 15_000 });
    expect((await ask("hill", "予定Dを整理して")).result).toMatchObject({ ok: true });

    staff.release("アプリB");
    staff.release("メモC");
    expect(staff.most).toBeLessThanOrEqual(4);
  });
});

describe("ワーカーの回し方（T-104）", () => {
  it("呼び出しは上限の本数まで並べて走らせ、そのあいだも手は進む。閉じるときは走っているものを待つ", async () => {
    const gates: PromiseWithResolvers<void>[] = [];
    let queued = 6;
    let steps = 0;
    const generate = vi.fn(async () => {
      if (queued === 0) return false;
      queued--;
      const gate = Promise.withResolvers<void>();
      gates.push(gate);
      await gate.promise;
      return true;
    });
    const workers = startWorkers({
      generate,
      step: async () => {
        steps++;
      },
      onError: (err) => {
        throw err;
      },
      lanes: 3,
      tickMs: 5,
    });
    try {
      await vi.waitFor(() => expect(gates).toHaveLength(3));
      // 3本が返事を待っていても、手は進み続け、4本目は足さない。
      const before = steps;
      await vi.waitFor(() => expect(steps).toBeGreaterThan(before + 3));
      expect(workers.generating).toBe(3);
      expect(gates).toHaveLength(3);

      // 1本が終わると、その本が次の仕事を取る。
      gates[0]!.resolve();
      await vi.waitFor(() => expect(gates).toHaveLength(4));
      expect(workers.generating).toBe(3);
    } finally {
      let closed = false;
      const closing = workers.close().then(() => {
        closed = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(closed).toBe(false);
      for (const gate of gates) gate.resolve();
      await closing;
    }
    // 閉じたあとは、新しい仕事を取らない。
    expect(gates.length).toBeLessThan(6);
  });
});
