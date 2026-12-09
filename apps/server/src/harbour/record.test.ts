import { fileURLToPath } from "node:url";
import { StaffRunId, StaffWorkId, UserId, WorldView, type HarbourImport, type TextRequest } from "@aurora/contracts";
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
import { createStaff, localStaffModel } from "../staff/index.ts";
import { companyPersona, createHarbour, registerHarbourPortraits } from "./index.ts";

const config = loadConfig({ NODE_ENV: "test" });
const start = Date.parse("2026-12-09T03:00:00.000Z");
let clock = start;
const now = () => new Date(clock);
const alice = UserId.parse("aaaaaaaa-0000-4000-8000-0000000000a1");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-0000000000b2");
const carol = UserId.parse("cccccccc-0000-4000-8000-0000000000c3");
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const run = (n: number) => StaffRunId.parse(uuid("5a5a5a5a", n));
const work = (n: number) => StaffWorkId.parse(uuid("3b3b3b3b", n));
let sent = 0;
/** 命令ごとに新しい番号（同じ番号の命令は、受付が1回にまとめる）。 */
const commandId = () => uuid("c0c0c0c0", ++sent);

/** 1×1 の webp。 */
const webp = "UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";
const portrait = `data:image/webp;base64,${webp}`;

describe("航海記録をサーバーに置く（T-098）", () => {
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
    sent = 0;
    for (const [index, id] of [alice, bob, carol].entries()) {
      await db.query("insert into users (id, google_sub, display_name, created_at) values ($1, $2, $3, $4)", [
        id,
        `record-${index}`,
        `試用${index}`,
        now().toISOString(),
      ]);
    }
    // carol は利用条件に同意していない。
    for (const id of [alice, bob]) {
      await db.query(
        "insert into consents (user_id, consent_version, processing_countries, adult, accepted_at) values ($1, $2, $3, true, $4)",
        [id, config.consent.version, config.consent.countries, now().toISOString()],
      );
    }
  });
  afterAll(async () => {
    await db.close();
  });

  /** 関門・社員・港・サーバーを、通常起動と同じつなぎ方で組む（社員は模擬の社員）。 */
  async function runtime() {
    const ports = createFakePorts({ costMicroUsd: 3 });
    const requests: TextRequest[] = [];
    const model = localStaffModel(undefined, 7);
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
      personas: companyPersona,
      ledger,
      now,
    });
    const harbour = createHarbour({ db, ledger, generation: gateway, storage: ports.storage, model: "fake", now });
    const app = await buildApp({
      config,
      db,
      now,
      auth: createFakeAuth("test"),
      game: {
        commands: { ...harbour.commands, ...staff.commands },
        projection: async (tx, userId) => ({
          harbour: await harbour.read(tx, userId),
          staff: await staff.read(tx, userId),
        }),
      },
    });
    registerHarbourPortraits(app, db);
    const post = async (user: UserId, command: object) =>
      (
        await app.inject({
          method: "POST",
          url: "/api/command",
          headers: { [DEV_USER_HEADER]: user },
          payload: { commandId: commandId(), command },
        })
      ).json();
    const view = async (user: UserId) => {
      const response = await app.inject({ method: "GET", url: "/api/view", headers: { [DEV_USER_HEADER]: user } });
      expect(response.statusCode).toBe(200);
      return WorldView.parse(response.json());
    };
    const record = async (user: UserId) => (await view(user)).harbour?.record;
    const coins = async (user: UserId) => (await view(user)).wallet.coins;
    const drain = async () => {
      for (let index = 0; index < 200; index++) {
        clock += 1000;
        const generated = await gateway.workOne();
        const advanced = await staff.workOne();
        if (!generated && !advanced) return;
      }
      throw new Error("社員の処理が止まりませんでした。");
    };
    /** 名前から会社を開くまで進める。 */
    const open = async (user: UserId, partner = "mio", name = "汐風制作室") => {
      for (const command of [
        { type: "harbour.begin", player: "汐見" },
        { type: "harbour.listen" },
        { type: "harbour.choose", partner },
        { type: "harbour.found", name },
      ]) {
        expect(await post(user, command)).toMatchObject({ ok: true });
      }
    };
    const ask = (user: UserId, n: number, text: string, companyId = "studio", workId = work(n)) =>
      post(user, { type: "staff.ask", runId: run(n), workId, companyId, text });
    /** 社員に頼んで、作品を作り終えるまで進める。 */
    const make = async (user: UserId, n: number, text: string, companyId = "studio") => {
      expect(await ask(user, n, text, companyId)).toMatchObject({ ok: true });
      await drain();
      return work(n);
    };
    return { app, post, view, record, coins, drain, open, ask, make, requests };
  }

  async function eventTypes(user: UserId) {
    const rows = await db.query<{ type: string }>(
      "select envelope #>> '{event,type}' as type from events where user_id = $1 order by seq",
      [user],
    );
    return rows.map(({ type }) => type);
  }
  /** 街に出したことを知らせた出来事の数（頼んだときの作品の知らせは数えない）。 */
  async function releaseEvents(user: UserId) {
    const [row] = await db.query<{ n: number }>(
      `select count(*)::int as n from events where user_id = $1
       and envelope #>> '{event,type}' = 'staff.work_changed' and envelope #>> '{event,work,releasedAt}' is not null`,
      [user],
    );
    return row?.n;
  }
  async function coinLedger(user: UserId) {
    const rows = await db.query<{ kind: string; coins: string; key: string }>(
      `select kind, coins::text as coins, idempotency_key as key from coin_ledger where user_id = $1 order by position`,
      [user],
    );
    return rows.map(({ kind, coins, key }) => [kind, Number(coins), key]);
  }

  it("名前から会社を開くまで1つずつ進める。再送は1回として扱い、順番の違う命令は断る", async () => {
    const { app, post, record, coins } = await runtime();
    try {
      expect(await record(alice)).toBeNull();
      expect(await post(alice, { type: "harbour.listen" })).toMatchObject({ ok: false, code: "not_accepted" });
      expect(await post(alice, { type: "harbour.begin", player: "汐見" })).toEqual({ ok: true });
      expect(await record(alice)).toMatchObject({
        player: "汐見",
        phase: "arrival",
        source: "new",
        welcome: false,
        companies: [],
        furniture: [],
        released: 0,
      });
      // 同じ名前の再送は1回。違う名前や、先の段の命令は断る。
      expect(await post(alice, { type: "harbour.begin", player: "汐見" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.begin", player: "別の名前" })).toMatchObject({
        ok: false,
        code: "not_accepted",
      });
      expect(await post(alice, { type: "harbour.found", name: "早すぎる会社" })).toMatchObject({
        ok: false,
        code: "not_accepted",
      });

      expect(await post(alice, { type: "harbour.listen" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.listen" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.choose", partner: "kai" })).toEqual({ ok: true });
      expect(await record(alice)).toMatchObject({ phase: "founding", partner: "kai" });
      expect(await post(alice, { type: "harbour.choose", partner: "kai" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.choose", partner: "nagi" })).toMatchObject({
        ok: false,
        code: "not_accepted",
      });
      expect(await post(alice, { type: "harbour.reconsider" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.reconsider" })).toEqual({ ok: true });
      const partners = await record(alice);
      expect(partners).toMatchObject({ phase: "partners" });
      expect(partners).not.toHaveProperty("partner");
      expect(await post(alice, { type: "harbour.choose", partner: "mio" })).toEqual({ ok: true });

      expect(await post(alice, { type: "harbour.found", name: "汐風制作室" })).toEqual({
        ok: true,
        data: { coins: 100 },
      });
      expect(await record(alice)).toEqual({
        player: "汐見",
        phase: "harbour",
        welcome: true,
        source: "new",
        companies: [{ id: "studio", name: "汐風制作室", agent: "澪", face: "mio", tone: "穏やか", preference: "" }],
        furniture: [],
        released: 0,
        updatedAt: now().toISOString(),
      });
      // 開いたあとの同じ名前の再送は、支度金を足さない。
      expect(await post(alice, { type: "harbour.found", name: "汐風制作室" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.found", name: "別の会社" })).toMatchObject({
        ok: false,
        code: "not_accepted",
      });
      expect(await coins(alice)).toBe(100);

      expect(await post(alice, { type: "harbour.greeted" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.rename", player: "汐見 遥" })).toEqual({ ok: true });
      expect(await record(alice)).toMatchObject({ player: "汐見 遥", welcome: false });

      expect(await coinLedger(alice)).toEqual([["milestone", 100, "harbour:welcome"]]);
      // 変わった命令ごとに1つ（始める・聞く・選ぶ・考え直す・選ぶ・開く・あいさつ・名前）。再送は数えない。
      expect((await eventTypes(alice)).filter((type) => type === "harbour.record_changed")).toHaveLength(8);

      // 同意していない利用者は始められない。ほかの利用者からは見えない。
      expect(await post(carol, { type: "harbour.begin", player: "未同意" })).toMatchObject({
        ok: false,
        code: "not_accepted",
      });
      expect(await record(bob)).toBeNull();
      expect(await eventTypes(bob)).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("空地と家具は、街に出した数とコインで開く。足りなければ何も変えない", async () => {
    const { app, post, record, coins, open, make } = await runtime();
    try {
      await open(alice);
      expect(await post(alice, { type: "harbour.build", plot: "west", name: "運河西の工房" })).toMatchObject({
        ok: false,
        code: "locked",
      });
      expect(await post(alice, { type: "harbour.place", item: "telescope" })).toMatchObject({
        ok: false,
        code: "locked",
      });

      const first = await make(alice, 1, "朝市の案内を作って");
      expect(await post(alice, { type: "staff.release", workId: first })).toEqual({
        ok: true,
        data: { workId: first, coins: 120 },
      });
      expect(await coins(alice)).toBe(220);
      // 波止場は2作、資料棚は二社目が要る。
      expect(await post(alice, { type: "harbour.build", plot: "quay", name: "波止場の店" })).toMatchObject({
        ok: false,
        code: "locked",
      });
      expect(await post(alice, { type: "harbour.place", item: "archive" })).toMatchObject({
        ok: false,
        code: "locked",
      });

      expect(await post(alice, { type: "harbour.build", plot: "west", name: "運河西の工房" })).toEqual({
        ok: true,
        data: { companyId: "west" },
      });
      expect(await post(alice, { type: "harbour.build", plot: "west", name: "運河西の工房" })).toEqual({
        ok: true,
        data: { companyId: "west" },
      });
      expect(await post(alice, { type: "harbour.place", item: "telescope" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.place", item: "telescope" })).toEqual({ ok: true });
      expect(await post(alice, { type: "harbour.place", item: "archive" })).toEqual({ ok: true });
      expect(await coins(alice)).toBe(30);
      const built = await record(alice);
      expect(built).toMatchObject({
        released: 1,
        companies: [
          { id: "studio", agent: "澪", face: "mio" },
          { id: "west", name: "運河西の工房", agent: "航", face: "ritsu", tone: "気さく", preference: "" },
        ],
      });
      expect([...(built?.furniture ?? [])].sort()).toEqual(["archive", "telescope"]);

      // 2作目で波止場の決まりは満たすが、コインが足りない。何も変えない。
      const second = await make(alice, 2, "運河の地図を作って", "west");
      expect(await post(alice, { type: "staff.release", workId: second })).toMatchObject({ ok: true });
      expect(await coins(alice)).toBe(150);
      const before = await record(alice);
      expect(await post(alice, { type: "harbour.build", plot: "quay", name: "波止場の店" })).toMatchObject({
        ok: false,
        code: "not_enough_coins",
      });
      expect(await coins(alice)).toBe(150);
      expect(await record(alice)).toEqual(before);

      expect(await coinLedger(alice)).toEqual([
        ["milestone", 100, "harbour:welcome"],
        ["milestone", 120, `staff:${first}:release`],
        ["spend", -120, "harbour:build:west"],
        ["spend", -30, "harbour:furniture:telescope"],
        ["spend", -40, "harbour:furniture:archive"],
        ["milestone", 120, `staff:${second}:release`],
      ]);
    } finally {
      await app.close();
    }
  });

  it("社員の人格は会社から作り、頼んだときのものを、その頼みの終わりまで使う", async () => {
    const { app, post, open, ask, drain, requests } = await runtime();
    try {
      // 会社がなければ頼めない。
      expect(await ask(alice, 1, "朝市の案内を作って")).toMatchObject({ ok: false, code: "not_found" });
      await open(alice, "kai", "港の編集室");
      const studio = { type: "harbour.customize", companyId: "studio", face: "kai" };
      expect(
        await post(alice, {
          ...studio,
          agent: "灯",
          tone: "端的",
          preference: "見出しは短く。",
          greeting: "よろしく。",
        }),
      ).toEqual({ ok: true });
      expect(await ask(alice, 1, "朝市の案内を作って")).toMatchObject({ ok: true });
      // 頼んだあとに社員を変えても、この頼みは頼んだときの社員のまま。
      expect(await post(alice, { ...studio, agent: "灯台", tone: "気さく", preference: "" })).toEqual({ ok: true });
      await drain();
      expect(requests.length).toBeGreaterThan(1);
      for (const { system } of requests) {
        expect(system).toContain("あなたは港の編集室で働くAIの社員、灯です");
        expect(system).toContain("口調は端的です");
        expect(system).toContain("利用者と決めた、一緒に仕事をするときの約束：見出しは短く。");
        // 利用者を航海記録の名前で呼ぶ（T-099）。
        expect(system).toContain("呼びかけには、次のJSON文字列に入った本人の名前をそのまま使う。");
        expect(system).toContain('"汐見"');
      }
      expect(await db.query("select persona from staff_runs where user_id = $1 and id = $2", [alice, run(1)])).toEqual([
        { persona: { name: "灯", company: "港の編集室", tone: "端的", preference: "見出しは短く。", owner: "汐見" } },
      ]);

      // 次の頼みは、変えたあとの社員で。
      requests.length = 0;
      expect(await ask(alice, 2, "見出しを足して", "studio", work(1))).toMatchObject({ ok: true });
      await drain();
      expect(requests[0]?.system).toContain("あなたは港の編集室で働くAIの社員、灯台です");
      expect(requests[0]?.system).not.toContain("一緒に仕事をするときの約束");

      // まだない会社と、ほかの利用者の会社には頼めない。
      expect(await ask(alice, 3, "運河の地図", "west")).toMatchObject({ ok: false, code: "not_found" });
      expect(await ask(bob, 4, "運河の地図")).toMatchObject({ ok: false, code: "not_found" });
    } finally {
      await app.close();
    }
  });

  it("作品を街に出すお祝いは1作に1回。作業中の作品と、ファイルのない作品は出せない", async () => {
    const { app, post, view, coins, open, ask, drain } = await runtime();
    try {
      await open(alice);
      expect(await ask(alice, 1, "朝市の案内を作って")).toMatchObject({ ok: true });
      // 頼むと、画面が出来事だけで追えるよう、作品を先に知らせてから頼みを知らせる。
      expect((await eventTypes(alice)).slice(-2)).toEqual(["staff.work_changed", "staff.run_changed"]);
      expect(await post(alice, { type: "staff.release", workId: work(1) })).toMatchObject({ ok: false, code: "busy" });
      expect(await post(alice, { type: "staff.stop", runId: run(1) })).toMatchObject({ ok: true });
      await drain();
      expect(await post(alice, { type: "staff.release", workId: work(1) })).toMatchObject({
        ok: false,
        code: "locked",
      });

      expect(await ask(alice, 2, "もう一度作って", "studio", work(1))).toMatchObject({ ok: true });
      await drain();
      expect(await post(alice, { type: "staff.release", workId: work(1) })).toEqual({
        ok: true,
        data: { workId: work(1), coins: 120 },
      });
      expect(await post(alice, { type: "staff.release", workId: work(1) })).toEqual({
        ok: true,
        data: { workId: work(1) },
      });
      expect(await coins(alice)).toBe(220);
      expect((await view(alice)).staff?.works[0]).toMatchObject({ id: work(1), releasedAt: now().toISOString() });
      expect((await view(alice)).harbour?.record).toMatchObject({ released: 1 });
      expect(await releaseEvents(alice)).toBe(1);

      // ほかの利用者の作品と、ない作品は出せない。
      expect(await post(bob, { type: "staff.release", workId: work(1) })).toMatchObject({
        ok: false,
        code: "not_found",
      });
      expect(await post(alice, { type: "staff.release", workId: work(9) })).toMatchObject({
        ok: false,
        code: "not_found",
      });
      expect(await coins(bob)).toBe(0);
      expect((await view(bob)).staff?.works).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("端末の記録を取り込む。作品はファイルの版に、残高は台帳に入り、取り込みは1回だけ", async () => {
    const { app, post, view, record, coins, ask, drain, requests } = await runtime();
    const device: HarbourImport = {
      player: "汐見",
      phase: "harbour",
      welcome: false,
      companies: [
        {
          id: "studio",
          name: "汐風制作室",
          agent: "澪",
          face: "mio",
          tone: "穏やか",
          preference: "短く書く。",
          greeting: "おかえりなさい。",
        },
        { id: "west", name: "運河西の工房", agent: "航", face: "ritsu", tone: "気さく", preference: "" },
      ],
      furniture: ["telescope"],
      coins: 250,
      works: [
        {
          companyId: "studio",
          title: "灯台の手紙",
          body: "嵐の夜、灯台守は古い手紙を開いた。",
          notes: "取材：灯台は明治の建築。",
          released: true,
          versions: [{ title: "灯台の手紙（初稿）", body: "嵐の夜、手紙を開いた。" }],
        },
        {
          companyId: "west",
          title: "運".repeat(42),
          body: "運河の朝の地図。",
          notes: "",
          released: false,
          versions: [],
        },
      ],
    };
    try {
      expect(await post(alice, { type: "harbour.import", record: device })).toEqual({ ok: true, data: { works: 2 } });
      expect(await record(alice)).toMatchObject({
        player: "汐見",
        phase: "harbour",
        source: "device",
        welcome: false,
        companies: [
          { id: "studio", agent: "澪", preference: "短く書く。", greeting: "おかえりなさい。" },
          { id: "west", agent: "航" },
        ],
        furniture: ["telescope"],
        released: 1,
      });
      expect(await coins(alice)).toBe(250);
      expect(await coinLedger(alice)).toEqual([["adjust", 250, "harbour:import"]]);

      // あとの作品ほど新しい。題は40字まで。
      const [west, studio] = (await view(alice)).staff?.works ?? [];
      expect(west).toMatchObject({ companyId: "west", title: "運".repeat(40) });
      expect(west).not.toHaveProperty("releasedAt");
      expect(west?.files.map(({ path, version }) => [path, version])).toEqual([["本文.md", 1]]);
      expect(studio).toMatchObject({
        companyId: "studio",
        title: "灯台の手紙",
        releasedAt: new Date(clock - 1).toISOString(),
      });
      expect(studio?.files.map(({ path, version }) => `${path}@${version}`).sort()).toEqual(["メモ.md@1", "本文.md@2"]);
      const files = await db.query<{ path: string; version: number; content: string; run: string | null }>(
        "select path, version, content, run_id as run from staff_files where user_id = $1 and work_id = $2",
        [alice, studio?.id],
      );
      expect(files.map(({ path, version, content, run }) => [path, version, content, run]).sort()).toEqual(
        [
          ["本文.md", 1, "# 灯台の手紙（初稿）\n\n嵐の夜、手紙を開いた。", null],
          ["本文.md", 2, "# 灯台の手紙\n\n嵐の夜、灯台守は古い手紙を開いた。", null],
          ["メモ.md", 1, "取材：灯台は明治の建築。", null],
        ].sort(),
      );

      // 取り込みは1回だけ。始め直しもできない。
      expect(await post(alice, { type: "harbour.import", record: device })).toMatchObject({
        ok: false,
        code: "not_accepted",
      });
      expect(await post(alice, { type: "harbour.begin", player: "汐見" })).toMatchObject({
        ok: false,
        code: "not_accepted",
      });

      // 取り込んだ作品の続きを、取り込んだ社員（約束つき）に頼める。社員は取り込んだファイルを見る。
      expect(await ask(alice, 1, "見出しを足して", "studio", studio?.id)).toMatchObject({ ok: true });
      await drain();
      expect(requests[0]?.system).toContain("利用者と決めた、一緒に仕事をするときの約束：短く書く。");
      const [listed] = await db.query<{ content: string }>(
        "select content from staff_messages where user_id = $1 and run_id = $2 and tool = 'list_files'",
        [alice, run(1)],
      );
      expect(listed?.content).toContain("本文.md");

      // 街に出した作品は、出し直してもお祝いを足さない。出していない作品は、ファイルがあれば出せる。
      expect(await post(alice, { type: "staff.release", workId: studio?.id })).toEqual({
        ok: true,
        data: { workId: studio?.id },
      });
      expect(await post(alice, { type: "staff.release", workId: west?.id })).toMatchObject({
        ok: true,
        data: { coins: 120 },
      });
      expect(await coins(alice)).toBe(370);
      expect(await record(alice)).toMatchObject({ released: 2 });

      // 会社を開く前の記録（相棒を選んだところ）は、そこから続けられる。
      expect(
        await post(bob, {
          type: "harbour.import",
          record: {
            player: "旅人",
            phase: "founding",
            partner: "nagi",
            welcome: false,
            companies: [],
            furniture: [],
            coins: 0,
            works: [],
          },
        }),
      ).toEqual({ ok: true, data: { works: 0 } });
      expect(await record(bob)).toMatchObject({ phase: "founding", partner: "nagi", source: "device" });
      expect(await post(bob, { type: "harbour.found", name: "凪の工房" })).toEqual({ ok: true, data: { coins: 100 } });
      expect(await record(bob)).toMatchObject({
        companies: [{ id: "studio", name: "凪の工房", agent: "凪", face: "nagi", tone: "端的" }],
      });
      expect(await coins(bob)).toBe(100);
    } finally {
      await app.close();
    }
  });

  it("立ち絵は本人だけが読める。省けばそのまま、新しい絵で版を進め、null で外す", async () => {
    const { app, post, record, open } = await runtime();
    const get = (user: string, company = "studio") =>
      app.inject({ method: "GET", url: `/api/harbour/portraits/${company}`, headers: { [DEV_USER_HEADER]: user } });
    const studio = { type: "harbour.customize", companyId: "studio", agent: "澪", face: "mio", tone: "穏やか" };
    try {
      await open(alice);
      expect((await get(alice)).statusCode).toBe(404);
      expect(await post(alice, { ...studio, preference: "", portrait })).toEqual({ ok: true });
      expect((await record(alice))?.companies[0]).toMatchObject({ portrait: 1 });
      const image = await get(alice);
      expect(image.statusCode).toBe(200);
      expect(image.headers["content-type"]).toBe("image/webp");
      expect(image.headers["cache-control"]).toBe("private, max-age=86400");
      expect(image.rawPayload).toEqual(Buffer.from(webp, "base64"));
      // ほかの利用者と、認証できない要求と、ない会社には見せない。
      expect((await get(bob)).statusCode).toBe(404);
      expect((await get("not-a-user")).statusCode).toBe(401);
      expect((await get(alice, "lighthouse")).statusCode).toBe(404);
      expect((await get(alice, "west")).statusCode).toBe(404);

      expect(await post(alice, { ...studio, agent: "澪さん", preference: "丁寧に。" })).toEqual({ ok: true });
      expect((await record(alice))?.companies[0]).toMatchObject({
        agent: "澪さん",
        preference: "丁寧に。",
        portrait: 1,
      });
      expect(await post(alice, { ...studio, preference: "", portrait })).toEqual({ ok: true });
      expect((await record(alice))?.companies[0]).toMatchObject({ portrait: 2 });
      expect(await post(alice, { ...studio, preference: "", portrait: null })).toEqual({ ok: true });
      expect((await record(alice))?.companies[0]).not.toHaveProperty("portrait");
      expect((await get(alice)).statusCode).toBe(404);
      // まだない会社は変えられない。
      expect(await post(alice, { ...studio, companyId: "west", preference: "" })).toMatchObject({
        ok: false,
        code: "not_found",
      });
    } finally {
      await app.close();
    }
  });
});
