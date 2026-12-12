import { UserId, WorldView } from "@aurora/contracts";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DEFAULT_DEV_USER_ID, DEV_USER_HEADER } from "../auth/fake.ts";
import { ConfigError, loadConfig, type EnvSource } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { loadLocalLive, prepareLocalLive } from "./local-live.ts";
import { buildLocalStory } from "./local-preview.ts";

const glm = "zai-org/GLM-5.3-Flash";
const deepseek = "deepseek-ai/DeepSeek-V4.1-Flash";
const secret = "fake-key-do-not-print";
const house = { TEXT_HOUSE_API_KEY: secret, TEXT_HOUSE_MODEL: glm, TEXT_HOUSE_FALLBACK_MODEL: deepseek };
const trial = { AURORA_LOCAL_STORY: "1", AURORA_LOCAL_LIVE: "1" };
const local = loadConfig({});

const problem = (env: EnvSource, config = local) => {
  try {
    loadLocalLive(env, config);
  } catch (error) {
    return error;
  }
  return undefined;
};

/** 道具を呼ぶ返事か、報告だけの返事。1回の原価は (input * 0.15 + 200 * 0.5) マイクロドル。 */
function sse(reply: { text?: string; call?: { name: string; args: object } }, input = 1000) {
  const packets = [
    {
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
      usage: { prompt_tokens: input, completion_tokens: 200 },
    },
  ];
  return new Response(packets.map((packet) => `data: ${JSON.stringify(packet)}\n\n`).join("") + "data: [DONE]\n\n");
}

describe("手元の試用の社員を実AIにする（偽の DeepInfra。T-121）", { timeout: 40_000 }, () => {
  let root: string;
  let db: Awaited<ReturnType<typeof createPgliteDb>>;
  let app: Awaited<ReturnType<typeof buildLocalStory>> | undefined;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "aurora-local-live-"));
    db = await createPgliteDb();
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
  });
  afterEach(async () => {
    await app?.close();
    app = undefined;
    await db.close();
    await rm(root, { recursive: true });
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  async function start(request?: typeof fetch) {
    const settings = request && loadLocalLive({ ...trial, ...house }, local);
    const live = settings && (await prepareLocalLive(settings, request));
    app = await buildLocalStory({ ...local, logLevel: "silent" }, db, root, { staffDelayMs: 0, live });
    return app;
  }

  /** 利用者1人ぶんの操作。港を開いて、頼み、終わるまで待つ。 */
  function person(userId: UserId = DEFAULT_DEV_USER_ID) {
    const headers = { origin: local.publicOrigin, [DEV_USER_HEADER]: userId };
    const command = async (command: object) => {
      const reply = await app!.inject({
        method: "POST",
        url: "/api/command",
        headers,
        payload: { commandId: randomUUID(), command },
      });
      expect(reply.json()).toMatchObject({ ok: true });
    };
    const view = async () => WorldView.parse((await app!.inject({ url: "/api/view", headers })).json());
    return {
      command,
      async open() {
        await command({ type: "harbour.begin", player: "汐見" });
        await command({ type: "harbour.listen" });
        await command({ type: "harbour.choose", partner: "mio" });
        await command({ type: "harbour.found", name: "汐風制作室" });
      },
      async ask(text: string, workId: string = randomUUID()) {
        const runId = randomUUID();
        await command({ type: "staff.ask", runId, workId, companyId: "studio", text });
        await vi.waitFor(
          async () => expect((await view()).staff?.runs.find(({ id }) => id === runId)?.state).not.toBe("working"),
          { timeout: 15_000 },
        );
        const { staff } = await view();
        return {
          run: staff?.runs.find(({ id }) => id === runId),
          files: staff?.works.find(({ id }) => id === workId)?.files.map(({ path }) => path),
        };
      },
    };
  }

  const charges = async () =>
    z
      .array(z.object({ cost: z.coerce.number() }))
      .parse(await db.query("select cost_micro_usd as cost from energy_ledger where kind = 'settle'"))
      .map(({ cost }) => cost);
  /** 今日、その利用者が使った分を台帳に入れる。 */
  async function spend(userId: UserId, costMicroUsd: number) {
    const id = randomUUID();
    const at = new Date().toISOString();
    await db.query(
      `insert into generation_jobs (id, user_id, idempotency_key, request_hash, kind, request, quote,
         estimate_micro_usd, charged_micro_usd, artifact_key, status, result, error_code, created_at, deadline, available_at, budget_at, finished_at)
       values ($1, $2, $3, $4, 'text', '', '{}', 10000, $5, $6, 'failed', '{"ok":false,"code":"provider_unknown"}', 'provider_unknown', $7, $8, $7, $7, $7)`,
      [
        id,
        userId,
        `test:${id}`,
        "0".repeat(64),
        costMicroUsd,
        randomUUID(),
        at,
        new Date(Date.parse(at) + 1000).toISOString(),
      ],
    );
  }

  it("社員の頼みが実AIへ行き、ファイルと報告が届き、原価が台帳に入る。鍵は残らない", async () => {
    const outputs = (["log", "info", "warn", "error"] as const).map((name) =>
      vi.spyOn(console, name).mockImplementation(() => {}),
    );
    const request = vi.fn<typeof fetch>(async (url, options) => {
      expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
      expect(options?.headers).toMatchObject({ Authorization: `Bearer ${secret}` });
      const body = JSON.parse(String(options?.body));
      expect(body.model).toBe(glm);
      const turn = body.messages.filter(({ role }: { role: string }) => role === "assistant").length;
      return turn === 0
        ? sse({ call: { name: "write_file", args: { path: "案内.md", content: "朝市は6時から。" } } })
        : sse({ text: "案内を書きました。" });
    });
    await start(request);
    const owner = person();
    await owner.open();
    const { run, files } = await owner.ask("朝市の案内を作って");
    expect(run).toMatchObject({ state: "done", reply: "案内を書きました。" });
    expect(files).toEqual(["案内.md"]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(await charges()).toEqual([250, 250]);

    // 社員のほかの文章（相談）は模擬のまま。実AIを呼ばない。
    await owner.command({
      type: "harbour.talk",
      consultId: randomUUID(),
      turnId: randomUUID(),
      companyId: "studio",
      text: "朝市の企画を考えたい",
    });
    await vi.waitFor(
      async () => expect(await db.query("select 1 from generation_jobs where status = 'done'")).toHaveLength(3),
      { timeout: 10_000 },
    );
    expect(request).toHaveBeenCalledTimes(2);

    const tables = z
      .array(z.object({ name: z.string() }))
      .parse(await db.query("select tablename as name from pg_tables where schemaname = 'public'"));
    for (const { name } of tables)
      expect(JSON.stringify(await db.query(`select * from "${name}"`))).not.toContain(secret);
    expect(JSON.stringify(outputs.map((output) => output.mock.calls))).not.toContain(secret);
  });

  it("全員の合計で1日の上限に届くと、次の呼び出しをしない。起こし直しても続きから数え、模擬は止めない", async () => {
    // 1回 0.0085 ドル。見込み 0.01 ドルを足して 0.5 ドルを超えるところで止まる。
    const request = vi.fn<typeof fetch>(async () =>
      sse({ call: { name: "write_file", args: { path: "案内.md", content: "朝市" } } }, 56_000),
    );
    await start(request);
    const owner = person();
    await owner.open();
    const other = UserId.parse(randomUUID());
    await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,'other','別の人',$2)", [
      other,
      new Date().toISOString(),
    ]);
    // ほかの利用者が使った 0.475 ドル。足して 0.485、0.4935（どちらも出せる）、3回目の見込みは 0.502 で出せない。
    await spend(other, 475_000);
    const { run, files } = await owner.ask("朝市の案内を作って");
    expect(run).toMatchObject({ state: "failed", failure: "daily_limit" });
    expect(files).toEqual(["案内.md"]);
    expect(await charges()).toEqual([8500, 8500]);
    expect(request).toHaveBeenCalledTimes(2);

    await app?.close();
    await start(request);
    expect((await owner.ask("もう一度")).run).toMatchObject({ failure: "daily_limit" });
    expect(request).toHaveBeenCalledTimes(2);

    // 同じ日に模擬の試用へ戻しても、費用のかからない模擬の社員は働ける。
    await app?.close();
    await start();
    expect((await owner.ask("灯台の案内を作って")).run?.state).toBe("done");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("切り替えがなければ、鍵があっても社員は模擬で、通信しない", async () => {
    const network = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", network);
    expect(loadLocalLive({ ...house, AURORA_LOCAL_STORY: "1" }, local)).toBeUndefined();
    expect(loadLocalLive({ ...house, AURORA_LOCAL_STORY: "1", AURORA_LOCAL_LIVE: "0" }, local)).toBeUndefined();
    await start();
    const owner = person();
    await owner.open();
    expect((await owner.ask("朝市の案内を作って")).run?.state).toBe("done");
    expect(network).not.toHaveBeenCalled();
    expect(await charges()).toEqual([0, 0, 0, 0, 0]);
  });

  it("設定が足りなければ名前だけを出して止まり、本番や試用の外では使えない", async () => {
    const missing = problem({ ...trial, TEXT_HOUSE_API_KEY: secret, TEXT_HOUSE_MODEL: " " });
    expect(missing).toBeInstanceOf(ConfigError);
    expect(String(missing)).toContain("TEXT_HOUSE_MODEL");
    expect(String(missing)).not.toContain(secret);
    expect(String(problem(trial))).toContain("TEXT_HOUSE_API_KEY");
    expect(String(problem({ ...trial, ...house, TEXT_HOUSE_FALLBACK_MODEL: glm }))).toContain(
      "TEXT_HOUSE_FALLBACK_MODEL",
    );
    expect(loadLocalLive({ ...trial, ...house, TEXT_HOUSE_FALLBACK_MODEL: "" }, local)).toMatchObject({
      TEXT_HOUSE_FALLBACK_MODEL: undefined,
    });

    for (const config of [
      { ...local, env: "production" as const },
      { ...local, authMode: "google" as const },
      { ...local, host: "0.0.0.0" },
    ]) {
      expect(String(problem({ ...trial, ...house }, config))).toContain("AURORA_LOCAL_LIVE");
    }
    expect(String(problem({ ...house, AURORA_LOCAL_LIVE: "1" }))).toContain("AURORA_LOCAL_LIVE");

    const live = await prepareLocalLive(loadLocalLive({ ...trial, ...house }, local)!);
    expect(live.notice).toContain(glm);
    expect(live.notice).toContain("0.5 ドル");
    expect(live.notice).not.toContain(secret);
  });

  it("try は、ターミナルと .env に何が残っていても模擬で起き、try:live だけが実AIになる", async () => {
    const script = new URL("../../../../tools/dev.mjs", import.meta.url).href;
    const { launchEnv } = (await import(script)) as {
      launchEnv(from: NodeJS.ProcessEnv, options?: { trial?: boolean; live?: boolean }): NodeJS.ProcessEnv;
    };
    const left = {
      ...house,
      AURORA_LOCAL_LIVE: "1",
      AURORA_LIVE_STORY: "1",
      AURORA_LIVE_HARBOUR: "1",
      NODE_ENV: "production",
      AUTH_MODE: "google",
      HOST: "0.0.0.0",
      PUBLIC_ORIGIN: "https://aurora.example",
    };
    const file = join(root, "left.env");
    await writeFile(
      file,
      Object.entries(left)
        .map(([name, value]) => `${name}=${value}`)
        .join("\n"),
    );
    /** ターミナルと .env の両方に残っているとき、サーバーが受け取る設定。 */
    const received = (options: object): NodeJS.ProcessEnv => {
      const env = launchEnv({ SystemRoot: process.env.SystemRoot, ...left }, options);
      const print = "process.stdout.write(JSON.stringify(process.env))";
      return JSON.parse(execFileSync(process.execPath, [`--env-file=${file}`, "-e", print], { env, encoding: "utf8" }));
    };
    const mock = received({ trial: true });
    expect(loadConfig(mock)).toMatchObject({ env: "development", authMode: "fake", host: "127.0.0.1" });
    expect(mock).toMatchObject({ AURORA_LOCAL_STORY: "1", AURORA_LIVE_STORY: "0", WEB_HOST: "0.0.0.0" });
    expect(loadLocalLive(mock, loadConfig(mock))).toBeUndefined();
    const live = received({ trial: true, live: true });
    expect(loadLocalLive(live, loadConfig(live))).toMatchObject({ TEXT_HOUSE_MODEL: glm });
    // 今までの dev も、残った切り替えで実AIにならない。
    expect(received({}).AURORA_LOCAL_LIVE).toBe("0");
  });
});
