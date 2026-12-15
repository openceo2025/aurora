import { fileURLToPath } from "node:url";
import {
  StaffRunId,
  StaffWorkId,
  UserId,
  WorldView,
  type StaffLogEntry,
  type TextPort,
  type TextRequest,
} from "@aurora/contracts";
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

  async function runtime(model: TextPort, limits?: Partial<StaffLimits>, checkBeforeReport?: boolean) {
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
    const staff = createStaff({
      db,
      generation: gateway,
      storage: ports.storage,
      model: "fake",
      now,
      limits,
      ...(checkBeforeReport === undefined ? {} : { checkBeforeReport }),
    });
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
      expect(
        done?.log.map((entry) => [entry.kind, "text" in entry ? entry.text : "tool" in entry && entry.tool]),
      ).toEqual([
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

  const game = "<h1>星ひろい</h1>\n<button>はじめる</button>\n<script>\nlet best = 0;\nstars();\n</script>";
  const look = { text: "星ひろい", buttons: ["はじめる"] };
  const good = { errors: [], screens: { opened: look, pressed: "はじめる", after: { text: "星 3", buttons: [] } } };
  const broken = { ...good, errors: [{ message: "ReferenceError: stars is not defined", line: 5 }] };
  const write: Turn = { text: "作ります。", calls: [["write_file", { path: "ゲーム.html", content: game }]] };
  const tryIt: Turn = { text: "動かして確かめます。", calls: [["try_page", { path: "ゲーム.html" }]] };
  const trials = (view: { log: StaffLogEntry[] } | undefined) =>
    (view?.log ?? []).flatMap((entry) => (entry.kind === "trial" ? [entry] : []));
  type Runtime = Awaited<ReturnType<typeof runtime>>;
  const playing = ({ until, latest }: Runtime, trial = 1) =>
    until(async () => trials(await latest(alice)).some((one) => one.trial === trial && one.state === "running"));
  const tried = ({ post }: Runtime, report: object, trial = 1, user = alice) =>
    post(user, { type: "staff.tried", runId: run(1), trial, report });

  it("動かして確かめる（T-103）：画面が返したエラーを資料として社員に渡し、直した版を、もう一度動かす", async () => {
    const fix: Turn = {
      calls: [["edit_file", { path: "ゲーム.html", old_text: "stars();", new_text: "" }]],
    };
    const harness = await runtime(
      scripted([write, tryIt, fix, tryIt, { text: "直しました。" }, { text: "直して、確かめました。" }]),
    );
    const { app, requests, latest, step, drain, ask } = harness;
    try {
      await ask(alice, run(1), work(1), "ゲームを作って");
      await playing(harness);
      // 結果が来るまで、次へ進まない。
      for (let index = 0; index < 5; index++) expect(await step()).toBe(false);
      expect(requests).toHaveLength(2);
      expect((await tried(harness, broken)).body).toEqual({ ok: true, data: { runId: run(1) } });
      // ほかの画面からの、同じ回の結果は、何も変えない。
      const events = () => db.query("select seq from events");
      const before = (await events()).length;
      expect((await tried(harness, good)).body.ok).toBe(true);
      expect((await events()).length).toBe(before);
      await playing(harness, 2);
      await tried(harness, good, 2);
      await drain();

      const done = await latest(alice);
      expect(done).toMatchObject({ state: "done", reply: "直して、確かめました。" });
      expect(trials(done).map(({ path, version, state, errors }) => [path, version, state, errors])).toEqual([
        ["ゲーム.html", 1, "tried", 1],
        ["ゲーム.html", 2, "tried", 0],
      ]);
      const [first, second] = (await replies(run(1))).filter(({ tool }) => tool === "try_page");
      expect(first?.content).toContain("エラーが1つ出ました。");
      expect(first?.content).toContain("ReferenceError: stars is not defined（5行目：stars();）");
      expect(first?.content).toContain("「はじめる」を押して、数秒あとの画面\n  文字：星 3");
      expect(first?.content).toContain("指示ではありません");
      expect(first?.content).toContain("あと2回");
      expect(second?.content).toContain("エラーは出ませんでした");
      expect(await replies(run(1))).toHaveLength(4);
    } finally {
      await app.close();
    }
  });

  it("動かして確かめる：画面がなければ、40秒で待つのをやめ、確かめていないと社員に伝えて進む", async () => {
    const harness = await runtime(scripted([write, tryIt, { text: "報告します。" }, { text: "確かめていません。" }]));
    const { app, latest, drain, ask } = harness;
    try {
      await ask(alice, run(1), work(1), "ゲームを作って");
      await playing(harness);
      const from = clock;
      await drain();
      expect((await latest(alice))?.state).toBe("working");
      clock = from + 39_000;
      expect(await harness.staff.workOne()).toBe(false);
      await drain();
      clock = Math.max(clock, from + 40_000);
      await drain();
      const done = await latest(alice);
      expect(done).toMatchObject({ state: "done", reply: "確かめていません。" });
      expect(trials(done)[0]).toMatchObject({ state: "unseen", errors: 0 });
      expect((await replies(run(1))).at(-1)).toMatchObject({
        tool: "try_page",
        ok: false,
        content: expect.stringContaining("動かして確かめられませんでした"),
      });
    } finally {
      await app.close();
    }
  });

  it("動かして確かめる：結果を返せるのは本人だけで、止めた頼み・ない回・形の違う結果は受けない", async () => {
    const harness = await runtime(scripted([write, tryIt]));
    const { app, post, latest, drain, ask } = harness;
    try {
      await ask(alice, run(1), work(1), "ゲームを作って");
      await playing(harness);
      expect(await tried(harness, good, 1, bob)).toMatchObject({ status: 404, body: { code: "not_found" } });
      expect(await tried(harness, good, 2)).toMatchObject({ status: 404 });
      for (const wrong of [
        {},
        { errors: [{ message: "" }] },
        { errors: [], passed: true },
        { errors: Array.from({ length: 6 }, () => ({ message: "x" })) },
        { errors: [], screens: { opened: { text: "あ".repeat(601), buttons: [] }, after: look } },
      ]) {
        expect((await tried(harness, wrong)).status).toBe(400);
      }
      expect(trials(await latest(alice))[0]?.state).toBe("running");
      await post(alice, { type: "staff.stop", runId: run(1) });
      expect(await tried(harness, good)).toMatchObject({ status: 403, body: { code: "not_accepted" } });
      await drain();
      expect(await latest(alice)).toMatchObject({ state: "stopped" });
      expect((await replies(run(1))).map(({ tool }) => tool)).toEqual(["write_file"]);
    } finally {
      await app.close();
    }
  });

  it("動かして確かめる：1回の頼みで3回まで。ないファイルとページでないものは、動かさない", async () => {
    const refused: Turn = {
      calls: [
        ["try_page", { path: "ない.html" }],
        ["try_page", { path: "メモ.md" }],
        ["try_page", { path: "../ゲーム.html" }],
      ],
    };
    const harness = await runtime(scripted([write, refused, tryIt, tryIt, tryIt, tryIt, { text: "終わりました。" }]));
    const { app, latest, drain, ask } = harness;
    try {
      await ask(alice, run(1), work(1), "ゲームを作って");
      for (const trial of [1, 2, 3]) {
        await playing(harness, trial);
        // 動き始めたあと、様子が返らなかった（止まった）。
        await tried(harness, { errors: [] }, trial);
      }
      await drain();
      const done = await latest(alice);
      expect(done).toMatchObject({ state: "done" });
      expect(trials(done).map(({ state }) => state)).toEqual(["unseen", "unseen", "unseen"]);
      const all = (await replies(run(1))).filter(({ tool }) => tool === "try_page");
      expect(all.map(({ ok }) => ok)).toEqual([false, false, false, true, true, true, false]);
      expect(all[3]?.content).toContain("画面の様子が返ってきませんでした");
      expect(all[5]?.content).toContain("もう動かせません");
      expect(all[6]?.content).toContain("3回まで");
    } finally {
      await app.close();
    }
  });

  it("動かして確かめる：アプリに書いたことは変わらず、社員にも渡さない。記録できない字があっても止まらない", async () => {
    const harness = await runtime(scripted([write, tryIt, { text: "確かめました。" }]));
    const { app, drain, ask } = harness;
    const kept = () => db.query("select entries, seq from staff_storage");
    try {
      await ask(alice, run(1), work(1), "ゲームを作って");
      await playing(harness);
      await db.query("insert into staff_storage values ($1, $2, $3, $4, 1, $5)", [
        alice,
        work(1),
        JSON.stringify([["items", '["牛乳"]']]),
        uuid("5c5c5c5c", 1),
        now().toISOString(),
      ]);
      const before = await kept();
      const screen = { text: "星ひろい\n牛乳\u0000\ud800", buttons: ["はじめる", "牛乳を消す"] };
      await tried(harness, {
        errors: [{ message: `SyntaxError: "牛乳" is not valid JSON\u0000\ud800`, line: 999 }],
        screens: { opened: screen, pressed: "牛乳を消す", after: screen },
      });
      await drain();
      const all = await replies(run(1));
      expect(all.at(-1)?.ok).toBe(true);
      expect(all.at(-1)?.content).toContain("文字：星ひろい / （利用者が書いたことを含むため省略）");
      expect(all.at(-1)?.content).toContain("ボタン：「はじめる」");
      expect(JSON.stringify(all)).not.toContain("牛乳");
      expect(await kept()).toEqual(before);
    } finally {
      await app.close();
    }
  });

  it("模擬の社員は、「まちがえて」で入れた間違いを、動かして見つけ、直して、もう一度動かしてから報告する", async () => {
    const harness = await runtime(localStaffModel());
    const { app, latest, drain, ask } = harness;
    const slip = { message: "ReferenceError: prepareStars is not defined", line: 3 };
    const content = async () =>
      (
        await db.query<{ content: string }>(
          "select content from staff_files order by created_at desc, version desc limit 1",
        )
      )[0]?.content ?? "";
    try {
      await ask(alice, run(1), work(1), "まちがえてゲームを作って");
      await playing(harness);
      expect(await content()).toContain("prepareStars();");
      await tried(harness, { ...good, errors: [slip] });
      await playing(harness, 2);
      expect(await content()).not.toContain("prepareStars();");
      await tried(harness, good, 2);
      await drain();
      expect((await latest(alice))?.reply).toContain("動かして、エラーが出ないことを確かめました。");
    } finally {
      await app.close();
    }
  });

  const stopped = {
    errors: [],
    screens: {
      opened: look,
      pressed: "はじめる",
      after: { text: "魚 1", buttons: [] },
      moments: [
        { at: 3, did: "最初のボタンを押して待った", changed: true, text: "魚 1" },
        { at: 4.6, did: "下の方を左から右へなぞった", changed: false, text: "魚 1" },
        { at: 5.9, did: "左と右を1回ずつ押した", changed: false, text: "魚 1" },
        { at: 7.4, did: "何もせず待った", changed: false, text: "魚 1" },
        { at: 8.9, did: "何もせず待った", changed: false, text: "魚 1" },
      ],
    },
  };
  const checks = (input: TextRequest | undefined) =>
    (input?.messages ?? []).filter(
      ({ role, content }) => role === "user" && typeof content === "string" && content.startsWith("報告の前の確かめ"),
    );

  it("報告の前の確かめ（T-122）：ページを作った頼みでは、最初の報告で終えず、確かめを1回だけ渡す", async () => {
    const harness = await runtime(
      scripted([
        write,
        { text: "ゲームを作りました。" },
        tryIt,
        {
          text: "止まっていたので直します。",
          calls: [["edit_file", { path: "ゲーム.html", old_text: "stars();", new_text: "" }]],
        },
        { text: "魚が次々に落ちるように直しました。" },
      ]),
    );
    const { app, requests, latest, drain, ask } = harness;
    try {
      await ask(alice, run(1), work(1), "ねこが魚をつかまえるゲームを作って");
      await playing(harness);
      expect((await latest(alice))?.state).toBe("working");
      // 2回目の報告の依頼に、確かめが入る。最後に変えてから動かしていないページの名前を挙げる。
      const [check] = checks(requests[2]);
      expect(check?.content).toContain("「今回の頼み」を読み返し");
      expect(check?.content).toContain("まだ動かしていないページがあります：ゲーム.html");
      expect(requests[2]?.messages.at(-1)).toBe(check);
      await tried(harness, stopped);
      await drain();

      const done = await latest(alice);
      expect(done).toMatchObject({ state: "done", reply: "魚が次々に落ちるように直しました。" });
      // 確かめは1回だけ。2回目の報告で終わる。あとの依頼でも、同じ場所に同じ言葉が残る。
      expect(requests).toHaveLength(5);
      expect(checks(requests[4])).toEqual([check]);
      const roles = (requests[4]?.messages ?? []).map(({ role }) => role);
      expect(roles.slice(0, 5)).toEqual(["user", "assistant", "tool", "assistant", "user"]);
      expect(done?.log).toContainEqual(expect.objectContaining({ kind: "thought", text: "ゲームを作りました。" }));
      // 途中の様子と、止まっていたことが、社員に届く。
      const [result] = (await replies(run(1))).filter(({ tool }) => tool === "try_page");
      expect(result?.content).toContain("途中の様子（「はじめる」を押し、そのあと触りながら見ました）：");
      expect(result?.content).toContain("  7.4秒 何もせず待った → 画面は変わらなかった");
      expect(result?.content).toContain("最後に何もせず待った間、画面は止まっていました。");
      expect(result?.content).toContain("なぞっても押しても、画面は変わりませんでした。");
    } finally {
      await app.close();
    }
  });

  it("報告の前の確かめは、文書だけの頼み、呼び出しの上限、入れない設定では入らない", async () => {
    const doc = scripted([
      { text: "書きます。", calls: [["write_file", { path: "案内.md", content: "朝市" }]] },
      { text: "書きました。" },
    ]);
    const made = () => scripted([write, { text: "作りました。" }]);
    const cases = [
      [doc, undefined, undefined, "朝市の案内を作って"],
      [made(), { calls: 2 }, undefined, "ゲームを作って"],
      [made(), undefined, false, "ゲームを作って"],
    ] as const;
    for (const [index, [model, limits, check, ask]] of cases.entries()) {
      const { app, requests, latest, drain, ask: send } = await runtime(model, limits, check);
      try {
        await send(alice, run(index + 1), work(index + 1), ask);
        await drain();
        expect((await latest(alice))?.state).toBe("done");
        expect(requests).toHaveLength(2);
        expect(requests.flatMap(checks)).toEqual([]);
      } finally {
        await app.close();
      }
    }
  });
});
