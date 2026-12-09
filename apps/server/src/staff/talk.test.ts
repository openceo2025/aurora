import { fileURLToPath } from "node:url";
import { StaffRunId, StaffWorkId, UserId, WorldView, type TextPort, type TextRequest } from "@aurora/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations, type Migration } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { createGateway } from "../gateway/index.ts";
import { createLedger } from "../ledger/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createStaff, localStaffModel, staffMarker, staffSayLimit, type StaffLimits } from "./index.ts";

// 社員と話す（T-099）：口を挟む・1回の質問・写しのやりとり。

const config = loadConfig({ NODE_ENV: "test" });
const start = Date.parse("2026-12-10T03:00:00.000Z");
let clock = start;
const now = () => new Date(clock);
const alice = UserId.parse("aaaaaaaa-0000-4000-8000-0000000000a1");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-0000000000b2");
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const run = (n: number) => StaffRunId.parse(uuid("5a5a5a5a", n));
const work = (n: number) => StaffWorkId.parse(uuid("3b3b3b3b", n));
let commands = 0;
const cmd = () => uuid("c0c0c0c0", ++commands);

/** 社員の1回の返事。calls は [道具の名前, 引数]。 */
interface Turn {
  text?: string;
  calls?: [string, object | string][];
}

/** 決まった返事を、何手目か（依頼の中の社員の返事の数）で返す部品。 */
function scripted(turns: Turn[]): TextPort {
  return {
    async *stream(input) {
      if (!input.system.includes(staffMarker)) throw new Error("社員の仕事だけを受け持つ部品です。");
      const index = input.messages.filter(({ role }) => role === "assistant").length;
      const turn = turns[index] ?? { text: "報告します。" };
      const toolCalls = (turn.calls ?? []).map(([name, args], position) => ({
        id: `call_${index}_${position}`,
        name,
        arguments: typeof args === "string" ? args : JSON.stringify(args),
      }));
      yield toolCalls.length > 0
        ? { type: "done", text: turn.text ?? "", usage: { costMicroUsd: 5 }, toolCalls }
        : { type: "done", text: turn.text ?? "報告します。", usage: { costMicroUsd: 5 } };
    },
  };
}

const question = { question: "雰囲気はどれにしますか？", choices: ["明るく", "落ち着いて"], recommended: "明るく" };

describe("社員と話す（T-099）", () => {
  let db: Db;
  let migrations: Migration[];

  beforeAll(async () => {
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
  });
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
    clock = start;
    for (const [index, id] of [alice, bob].entries()) {
      await db.query("insert into users (id, google_sub, display_name, created_at) values ($1, $2, $3, $4)", [
        id,
        `talk-${index}`,
        `試用${index}`,
        now().toISOString(),
      ]);
      await db.query(
        "insert into consents (user_id, consent_version, processing_countries, adult, accepted_at) values ($1, $2, $3, true, $4)",
        [id, config.consent.version, config.consent.countries, now().toISOString()],
      );
    }
  });
  afterAll(async () => {
    await db.close();
  });

  async function runtime(model: TextPort, limits?: Partial<StaffLimits>) {
    const ports = createFakePorts({ costMicroUsd: 3 });
    const requests: TextRequest[] = [];
    ports.text.house = {
      async *stream(input, context) {
        requests.push(input);
        yield* model.stream(input, context);
      },
    };
    const ledger = createLedger({
      db,
      now,
      async appendWalletChanged(tx, userId, event) {
        await appendEvent(tx, userId, now().toISOString(), event);
      },
    });
    const gateway = createGateway({
      db,
      ports,
      ledger,
      now,
      quote: () => ({
        estimateMicroUsd: 1000,
        reserveMilliEnergy: 0,
        userCapMicroUsd: 60_000,
        globalCapMicroUsd: 60_000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
      canRun: (userId, key) => staff.canRun(userId, key),
      async appendOutcome() {},
    });
    const staff = createStaff({ db, generation: gateway, storage: ports.storage, model: "fake", now, limits });
    const app = await buildApp({
      config,
      db,
      now,
      auth: createFakeAuth("test"),
      game: {
        commands: staff.commands,
        projection: async (tx, userId) => ({ staff: await staff.read(tx, userId) }),
      },
    });
    const post = async (user: UserId, command: object) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/command",
        headers: { [DEV_USER_HEADER]: user },
        payload: { commandId: cmd(), command },
      });
      return { status: response.statusCode, body: response.json<{ ok: boolean; code?: string; message?: string }>() };
    };
    const latest = async (user: UserId) => {
      const response = await app.inject({ method: "GET", url: "/api/view", headers: { [DEV_USER_HEADER]: user } });
      expect(response.statusCode).toBe(200);
      return WorldView.parse(response.json()).staff?.runs[0];
    };
    /** 時計を進めて、関門と社員を1手ずつ進める。 */
    const step = async () => {
      clock += 1000;
      const generated = await gateway.workOne();
      const advanced = await staff.workOne();
      return generated || advanced;
    };
    const drain = async () => {
      for (let index = 0; index < 200; index++) if (!(await step())) return;
      throw new Error("社員の処理が止まりませんでした。");
    };
    /** 条件が満たされるまで進める。 */
    const until = async (done: () => Promise<boolean>) => {
      for (let index = 0; index < 100; index++) {
        if (await done()) return;
        await step();
      }
      throw new Error("条件が満たされませんでした。");
    };
    const ask = (user: UserId, runId: string, workId: string, text: string) =>
      post(user, { type: "staff.ask", runId, workId, companyId: "studio", text });
    return { app, staff, requests, post, latest, step, drain, until, ask };
  }

  async function replies(runId: StaffRunId) {
    return db.query<{ tool: string; ok: boolean; content: string }>(
      `select tool, ok, content from staff_messages where user_id = $1 and run_id = $2 and role = 'tool' order by seq`,
      [alice, runId],
    );
  }

  it("口を挟んだ言葉は、次の呼び出しの直前に入り、すでに出した呼び出しの依頼は変わらない", async () => {
    const { app, requests, post, latest, step, drain, until, ask } = await runtime(
      scripted([
        { text: "まず一覧を見ます。", calls: [["list_files", {}]] },
        { text: "案内を書きます。", calls: [["write_file", { path: "案内.md", content: "朝市の案内" }]] },
        { text: "案内.md に書きました。" },
      ]),
    );
    try {
      expect((await ask(alice, run(1), work(1), "朝市の案内を作って")).body.ok).toBe(true);
      // 1回目の呼び出しを関門に出す（まだ提供元は呼んでいない）。
      await until(async () => (await db.query("select 1 from generation_jobs")).length > 0);
      expect(requests).toHaveLength(0);

      // 出したあとに口を挟む。1回目の依頼には入らず、2回目で渡す。
      const said = await post(alice, { type: "staff.say", runId: run(1), text: "  見出しは短めに  " });
      expect(said).toEqual({ status: 200, body: { ok: true, data: { runId: run(1) } } });
      expect((await latest(alice))?.log).toContainEqual(
        expect.objectContaining({ kind: "said", text: "見出しは短めに", heard: false }),
      );
      await until(async () => requests.length >= 2);
      expect(requests[0]?.messages).toHaveLength(1);
      const second = requests[1]?.messages ?? [];
      expect(second.map(({ role }) => role)).toEqual(["user", "assistant", "tool", "user"]);
      expect(second.at(-1)?.content).toContain("作業中の利用者から、ひとことが届きました。");
      expect(second.at(-1)?.content).toContain("見出しは短めに");
      await step();
      expect((await latest(alice))?.log).toContainEqual(
        expect.objectContaining({ kind: "said", text: "見出しは短めに", heard: true }),
      );

      await drain();
      const done = await latest(alice);
      expect(done).toMatchObject({ state: "done", reply: "案内.md に書きました。" });
      // やりとりは起きた順（言葉は、社員の1回目の返事より前に言った）。報告は reply に出て、やりとりには入らない。
      expect(done?.log.map((entry) => [entry.kind, "text" in entry ? entry.text : entry.tool])).toEqual([
        ["said", "見出しは短めに"],
        ["thought", "まず一覧を見ます。"],
        ["tool", "list_files"],
        ["thought", "案内を書きます。"],
        ["tool", "write_file"],
      ]);
      // 同じ手からは同じ依頼（口を挟んでも、1回目の依頼は変わっていない）。
      expect(requests).toHaveLength(3);
      expect(requests[2]?.messages.filter(({ role }) => role === "user")).toHaveLength(2);
    } finally {
      await app.close();
    }
  });

  it("報告しようとしたときに渡していない言葉があれば、終えずに渡して続ける。上限なら終えて、言葉は届かない", async () => {
    const turns = scripted([
      { text: "一覧を見ます。", calls: [["list_files", {}]] },
      { text: "できました。" },
      { text: "ひとことを受けて、言い回しを変えました。" },
    ]);
    const { app, requests, post, latest, drain, until, ask } = await runtime(turns);
    try {
      await ask(alice, run(1), work(1), "朝市の案内を作って");
      // 2回目の呼び出し（報告になる返事）を出したところで、口を挟む。
      await until(async () => (await db.query("select 1 from generation_jobs")).length === 2);
      await post(alice, { type: "staff.say", runId: run(1), text: "やっぱり短く" });
      await drain();
      const done = await latest(alice);
      expect(done).toMatchObject({ state: "done", reply: "ひとことを受けて、言い回しを変えました。" });
      expect(requests).toHaveLength(3);
      expect(requests[2]?.messages.map(({ role }) => role)).toEqual(["user", "assistant", "tool", "assistant", "user"]);
      // 報告にならなかった返事は、考えていることとして残る。
      expect(done?.log).toContainEqual(expect.objectContaining({ kind: "thought", text: "できました。" }));
      expect(done?.log).toContainEqual(expect.objectContaining({ kind: "said", heard: true }));
    } finally {
      await app.close();
    }

    // 呼び出しの上限（2回）に当たれば、終える。言葉は届かない。
    const limited = await runtime(turns, { calls: 2 });
    try {
      await limited.ask(alice, run(2), work(2), "灯台の案内を作って");
      const jobs = () => db.query("select 1 from generation_jobs where idempotency_key like $1", [`staff:${run(2)}:%`]);
      await limited.until(async () => (await jobs()).length === 2);
      await limited.post(alice, { type: "staff.say", runId: run(2), text: "やっぱり短く" });
      await limited.drain();
      const done = await limited.latest(alice);
      expect(done).toMatchObject({ state: "done", reply: "できました。" });
      expect(done?.log).toContainEqual(expect.objectContaining({ kind: "said", heard: false }));
    } finally {
      await limited.app.close();
    }
  });

  it("口を挟めるのは、本人の進めている頼みに10回まで", async () => {
    const { app, post, drain, ask } = await runtime(
      scripted([{ text: "一覧を見ます。", calls: [["list_files", {}]] }]),
    );
    try {
      await ask(alice, run(1), work(1), "朝市の案内を作って");
      // ほかの利用者からは、頼みがあることも分からない。
      expect(await post(bob, { type: "staff.say", runId: run(1), text: "こんにちは" })).toMatchObject({
        status: 404,
        body: { ok: false, code: "not_found" },
      });
      expect((await post(alice, { type: "staff.say", runId: run(1), text: "  " })).status).toBe(400);
      for (let index = 0; index < staffSayLimit; index++) {
        expect((await post(alice, { type: "staff.say", runId: run(1), text: `ひとこと${index}` })).body.ok).toBe(true);
      }
      expect(await post(alice, { type: "staff.say", runId: run(1), text: "もうひとこと" })).toMatchObject({
        status: 400,
        body: { ok: false, code: "locked", message: "1回の頼みで口を挟めるのは10回までです。" },
      });
      await drain();
      expect(await post(alice, { type: "staff.say", runId: run(1), text: "まだ間に合う？" })).toMatchObject({
        status: 403,
        body: { ok: false, code: "not_accepted", message: "社員はもう作業を終えています。続きを頼めます。" },
      });
    } finally {
      await app.close();
    }
  });

  it("社員が聞くと、答えるまで次へ進まない。答えは道具の返事で社員に届き、後ろの道具は実行しない", async () => {
    const { app, requests, post, latest, step, drain, until, ask } = await runtime(
      scripted([
        {
          text: "雰囲気を決める前に聞きます。",
          calls: [
            ["ask_question", question],
            ["write_file", { path: "案内.md", content: "先走った案内" }],
          ],
        },
        { calls: [["write_file", { path: "案内.md", content: "落ち着いた案内" }]] },
        { text: "落ち着いた雰囲気で書きました。" },
      ]),
    );
    try {
      await ask(alice, run(1), work(1), "朝市の案内を作って");
      await until(async () => (await latest(alice))?.log.some(({ kind }) => kind === "question") ?? false);
      const asked = await latest(alice);
      expect(asked?.state).toBe("working");
      expect(asked?.log.at(-1)).toEqual({
        kind: "question",
        text: "雰囲気はどれにしますか？",
        choices: ["明るく", "落ち着いて"],
        recommended: "明るく",
        expiresAt: new Date(clock + 120_000).toISOString(),
        at: new Date(clock).toISOString(),
      });
      // 答えるまでは、呼び出しを出さない。
      for (let index = 0; index < 5; index++) expect(await step()).toBe(false);
      expect(requests).toHaveLength(1);

      expect(await post(alice, { type: "staff.answer", runId: run(1), text: "落ち着いて" })).toEqual({
        status: 200,
        body: { ok: true, data: { runId: run(1) } },
      });
      // 2回目の答えは受けない。
      expect(await post(alice, { type: "staff.answer", runId: run(1) })).toMatchObject({
        status: 403,
        body: { code: "not_accepted", message: "答えを待っている質問はありません。" },
      });
      await drain();
      expect(await replies(run(1))).toEqual([
        { tool: "ask_question", ok: true, content: "利用者の答え：落ち着いて" },
        {
          tool: "write_file",
          ok: false,
          content: "質問の答えを見てから、呼び直してください。この呼び出しは実行していません。",
        },
        expect.objectContaining({ tool: "write_file", ok: true }),
      ]);
      const contents = await db.query<{ content: string }>("select content from staff_files where user_id = $1", [
        alice,
      ]);
      expect(contents).toEqual([{ content: "落ち着いた案内" }]);
      const done = await latest(alice);
      expect(done?.state).toBe("done");
      expect(done?.log.find(({ kind }) => kind === "question")).toMatchObject({
        answer: { text: "落ち着いて", by: "owner" },
      });
      // 質問の呼び出しは、道具の流れ（机の道具）に出さない。
      expect(done?.steps.map(({ tool }) => tool)).toEqual(["write_file", "write_file"]);
    } finally {
      await app.close();
    }
  });

  it("「おまかせ」と時間切れは、おすすめで進める", async () => {
    const turns = scripted([{ calls: [["ask_question", question]] }, { text: "明るい雰囲気で書きました。" }]);
    const omakase = await runtime(turns);
    try {
      await omakase.ask(alice, run(1), work(1), "朝市の案内を作って");
      await omakase.until(async () => (await omakase.latest(alice))?.log.length === 1);
      await omakase.post(alice, { type: "staff.answer", runId: run(1) });
      await omakase.drain();
      expect((await replies(run(1)))[0]?.content).toBe(
        "利用者は「おまかせ」と答えました。おすすめの「明るく」で進めてください。",
      );
      expect((await omakase.latest(alice))?.log[0]).toMatchObject({ answer: { text: "明るく", by: "omakase" } });
    } finally {
      await omakase.app.close();
    }

    const timeout = await runtime(turns, { answerWaitMs: 60_000 });
    try {
      await timeout.ask(alice, run(2), work(2), "灯台の案内を作って");
      await timeout.until(async () => (await timeout.latest(alice))?.log.length === 1);
      // 期限（60秒）までは待つ。過ぎたら、おすすめで進む。
      clock += 58_000;
      expect(await timeout.step()).toBe(false);
      await timeout.drain();
      expect((await replies(run(2)))[0]?.content).toBe(
        "利用者から答えがありませんでした。おすすめの「明るく」で進めてください。",
      );
      expect(await timeout.latest(alice)).toMatchObject({
        state: "done",
        log: [expect.objectContaining({ answer: expect.objectContaining({ text: "明るく", by: "timeout" }) })],
      });
    } finally {
      await timeout.app.close();
    }
  });

  it("聞けるのは1作品に1回まで。形の違う質問は失敗の返事で続き、やりとりにも出さない", async () => {
    const { app, post, latest, drain, until, ask } = await runtime(
      scripted([
        { calls: [["ask_question", question]] },
        { calls: [["ask_question", { ...question, choices: ["明るく"] }]] },
        { calls: [["ask_question", { ...question, recommended: "にぎやかに" }]] },
        { calls: [["ask_question", "{読めない"]] },
        { calls: [["ask_question", question]] },
        { text: "決めて書きました。" },
      ]),
    );
    try {
      await ask(alice, run(1), work(1), "朝市の案内を作って");
      await until(async () => (await latest(alice))?.log.some(({ kind }) => kind === "question") ?? false);
      await post(alice, { type: "staff.answer", runId: run(1), text: "明るく" });
      await drain();
      expect((await replies(run(1))).map(({ ok, content }) => [ok, content])).toEqual([
        [true, "利用者の答え：明るく"],
        [false, "choices は2〜4つにしてください。"],
        [false, "recommended は、choices の1つと同じ文にしてください。"],
        [false, "引数を JSON として読めませんでした。"],
        [false, "この作品では、もう聞きました。おすすめで決めて進めてください。"],
      ]);
      const done = await latest(alice);
      expect(done?.log.filter(({ kind }) => kind === "question")).toHaveLength(1);
      expect(done?.log.some(({ kind }) => kind === "tool")).toBe(false);

      // 同じ作品の続きの頼みでも、もう聞けない。
      await ask(alice, run(2), work(1), "続きを書いて");
      await drain();
      const next = await replies(run(2));
      expect(next[0]).toMatchObject({
        ok: false,
        content: "この作品では、もう聞きました。おすすめで決めて進めてください。",
      });
    } finally {
      await app.close();
    }
  });

  it("答えを待っている間に止めると、質問は答えないまま終わる。ほかの利用者は答えられない", async () => {
    const { app, post, latest, drain, until, ask } = await runtime(scripted([{ calls: [["ask_question", question]] }]));
    try {
      await ask(alice, run(1), work(1), "朝市の案内を作って");
      await until(async () => (await latest(alice))?.log.length === 1);
      expect(await post(bob, { type: "staff.answer", runId: run(1), text: "明るく" })).toMatchObject({ status: 404 });
      expect((await post(alice, { type: "staff.stop", runId: run(1) })).body.ok).toBe(true);
      await drain();
      const stopped = await latest(alice);
      expect(stopped).toMatchObject({ state: "stopped", stopReason: "user" });
      expect(stopped?.log[0]).not.toHaveProperty("answer");
      expect(await post(alice, { type: "staff.answer", runId: run(1) })).toMatchObject({
        status: 403,
        body: { code: "not_accepted" },
      });
    } finally {
      await app.close();
    }
  });

  it("模擬の社員は、「？」のある頼みで1回聞き、答えと口を挟んだ言葉をファイルと報告に入れる", async () => {
    const { app, post, latest, drain, until, ask } = await runtime(localStaffModel());
    try {
      await ask(alice, run(1), work(1), "朝市の案内を作って。雰囲気は？");
      await until(async () => (await latest(alice))?.log.some(({ kind }) => kind === "question") ?? false);
      const asked = await latest(alice);
      expect(asked?.log).toEqual([
        expect.objectContaining({ kind: "thought", text: "雰囲気を決める前に、1つだけ聞きます。" }),
        expect.objectContaining({
          kind: "question",
          choices: ["明るく", "落ち着いて", "にぎやかに"],
          recommended: "明るく",
        }),
      ]);
      await post(alice, { type: "staff.answer", runId: run(1), text: "にぎやかに" });
      await post(alice, { type: "staff.say", runId: run(1), text: "写真の場所も入れて" });
      await drain();
      const done = await latest(alice);
      expect(done?.reply).toBe(
        "朝市の案内を作って。雰囲気は？.md に「朝市の案内を作って。雰囲気は？」を書き、読み直して1か所直しました。" +
          "雰囲気は「にぎやかに」にしました。途中でいただいた「写真の場所も入れて」も受け取りました。",
      );
      const [file] = await db.query<{ content: string }>(
        "select content from staff_files where user_id = $1 order by version desc limit 1",
        [alice],
      );
      expect(file?.content).toContain("雰囲気：にぎやかに");
      expect(file?.content).toContain("いただいたひとこと：写真の場所も入れて");
      expect(
        done?.log.filter(({ kind }) => kind === "thought").map((entry) => ("text" in entry ? entry.text : "")),
      ).toEqual([
        "雰囲気を決める前に、1つだけ聞きます。",
        "まず、作業場のファイルを見ます。",
        "「朝市の案内を作って。雰囲気は？.md」を書きます。",
        "書いたものを読み直します。",
        "言い回しを1か所直します。",
      ]);
    } finally {
      await app.close();
    }
  });
});
