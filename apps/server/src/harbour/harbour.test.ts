import { fileURLToPath } from "node:url";
import { HarbourWorkId, UserId, WorldView, type Ports } from "@aurora/contracts";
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
import { harbourDraftMarker } from "./draft.ts";
import { createHarbour, draftKey, localHarbourWriter, rewriteKey } from "./index.ts";

const config = loadConfig({ NODE_ENV: "test" });
const start = Date.parse("2026-12-06T03:00:00.000Z");
let clock = start;
const now = () => new Date(clock);
const alice = UserId.parse("aaaaaaaa-0000-4000-8000-0000000000a1");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-0000000000b2");
const carol = UserId.parse("cccccccc-0000-4000-8000-0000000000c3");
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const work = (n: number) => HarbourWorkId.parse(uuid("81818181", n));
const cmd = (n: number) => uuid("c0c0c0c0", n);

function harbourPorts(): Ports {
  const ports = createFakePorts({ costMicroUsd: 3 });
  ports.text.house = localHarbourWriter(ports.text.house);
  return ports;
}

/** 最初の dirty 回は、英字の断片と中国語の字が混じった文章を返す書き手（T-084 の実AIの文章に混じったもの）。 */
function strayWriter(dirty: number) {
  const ports = createFakePorts({ costMicroUsd: 3 });
  const drafts: string[] = [];
  ports.text.house = {
    async *stream(input) {
      if (!input.system.includes(harbourDraftMarker)) throw new Error("港の文章だけを書く書き手です。");
      drafts.push(input.system);
      const body =
        drafts.length <= dirty
          ? "嵐の夜、stampa灯台の灯りに導かれた。父亲の字だった。"
          : "嵐の夜、灯台の灯りに導かれた。父の字だった。";
      yield {
        type: "done",
        text: JSON.stringify({ title: "灯台の手紙", body }),
        usage: { costMicroUsd: 0 },
      };
    },
  };
  return { ports, drafts };
}

describe("汐灯港をサーバーに通す", () => {
  let db: Db;
  let migrations: Migration[];

  beforeAll(async () => {
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
  });
  /** 空のデータベースに、list の移行と試験の利用者を入れる。 */
  async function reset(list: Migration[]) {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, list);
    clock = start;
    for (const [index, id] of [alice, bob, carol].entries()) {
      await db.query("insert into users (id, google_sub, display_name, created_at) values ($1, $2, $3, $4)", [
        id,
        `harbour-${index}`,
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
  }
  beforeEach(async () => {
    await reset(migrations);
  });
  afterAll(async () => {
    await db.close();
  });

  async function runtime(ports: Ports = harbourPorts()) {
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
      async appendOutcome() {},
    });
    const worker = () =>
      createHarbour({
        db,
        ledger,
        generation: gateway,
        storage: ports.storage,
        model: "fake",
        now,
      });
    const harbour = worker();
    const app = await buildApp({
      config,
      db,
      now,
      auth: createFakeAuth("test"),
      game: {
        commands: harbour.commands,
        projection: async (tx, userId) => ({ harbour: await harbour.read(tx, userId) }),
      },
    });
    const post = (user: UserId, commandId: string, command: object) =>
      app.inject({
        method: "POST",
        url: "/api/command",
        headers: { [DEV_USER_HEADER]: user },
        payload: { commandId, command },
      });
    const view = async (user: UserId) => {
      const response = await app.inject({ method: "GET", url: "/api/view", headers: { [DEV_USER_HEADER]: user } });
      expect(response.statusCode).toBe(200);
      return WorldView.parse(response.json());
    };
    const drain = async () => {
      for (let index = 0; index < 50; index++) {
        const generated = await gateway.workOne();
        const advanced = await harbour.workOne();
        if (!generated && !advanced) return;
      }
      throw new Error("港の処理が止まりませんでした。");
    };
    const commission = (user: UserId, commandId: string, workId: string, brief: string) =>
      post(user, commandId, { type: "harbour.commission", workId, companyId: "studio", kind: "text", brief });
    return { app, ledger, gateway, harbour, worker, post, view, drain, commission };
  }

  async function journal(user: UserId) {
    return db.query<{ type: string; state: string | null; text: string }>(
      `select envelope #>> '{event,type}' as type, envelope #>> '{event,work,state}' as state, envelope::text as text
       from events where user_id = $1 order by seq`,
      [user],
    );
  }
  async function count(sql: string, params: unknown[] = []) {
    const [row] = await db.query<{ n: string }>(`select count(*)::text as n from (${sql}) t`, params);
    return Number(row?.n);
  }

  it("一人のアカウントで、依頼→文章→編集→街に出すをHTTPで通す", async () => {
    const { app, view, post, drain, commission } = await runtime();
    try {
      const reply = await commission(alice, cmd(1), work(1), "朝市の案内を作って");
      expect(reply.statusCode).toBe(200);
      expect(reply.json()).toEqual({ ok: true, data: { workId: work(1) } });
      expect((await view(alice)).harbour?.works).toMatchObject([{ id: work(1), state: "drafting", title: "" }]);

      await drain();
      const drafted = (await view(alice)).harbour?.works[0];
      expect(drafted).toMatchObject({ state: "drafted", kind: "text", title: "朝市の案内を作って" });
      expect(drafted?.body).toContain("朝市の案内を作って");
      expect(drafted).not.toHaveProperty("answer");
      expect(drafted?.draftedAt).toBe(new Date(start).toISOString());

      clock += 60_000;
      const edit = {
        type: "harbour.edit",
        workId: work(1),
        title: "朝市の案内",
        body: "朝市は灯台の下で、日の出から開きます。",
      };
      expect((await post(alice, cmd(2), edit)).statusCode).toBe(200);
      const released = await post(alice, cmd(3), { type: "harbour.release", workId: work(1) });
      expect(released.json()).toEqual({ ok: true, data: { workId: work(1), coins: 120 } });

      const after = await view(alice);
      expect(after.harbour?.works).toMatchObject([
        { state: "released", title: "朝市の案内", body: "朝市は灯台の下で、日の出から開きます。" },
      ]);
      expect(after.harbour?.works[0]?.releasedAt).toBe(now().toISOString());
      expect(after.wallet).toMatchObject({ coins: 120, milliEnergy: 0 });

      const events = await journal(alice);
      expect(events.map(({ type, state }) => (state ? `${type}:${state}` : type))).toEqual([
        "harbour.work_changed:drafting",
        "harbour.work_changed:drafted",
        "harbour.work_changed:drafted",
        "wallet.changed",
        "harbour.work_changed:released",
      ]);
      // 文章の生成は関門を通り、予約0Eで、原価を台帳に記録する。
      const energy = await db.query<{ kind: string; milliEnergy: number; cost: number | null }>(
        `select kind, milli_energy as "milliEnergy", cost_micro_usd as cost from energy_ledger
         where user_id = $1 order by position`,
        [alice],
      );
      expect(energy.map(({ kind, milliEnergy }) => [kind, milliEnergy])).toEqual([
        ["reserve", 0],
        ["settle", 0],
      ]);
      // 手元の書き手は原価0。検査の呼び出しはない（T-095）。
      expect(energy[1]?.cost).not.toBeNull();
    } finally {
      await app.close();
    }
  });

  it("2つのアカウントで、作品・出来事・生成の仕事・残高が交差しない", async () => {
    const { app, view, post, drain, commission, gateway } = await runtime();
    try {
      expect((await commission(alice, cmd(1), work(1), "アリスの企画")).statusCode).toBe(200);
      expect((await commission(bob, cmd(1), work(2), "ボブの企画")).statusCode).toBe(200);
      await drain();

      expect((await view(alice)).harbour?.works.map(({ id }) => id)).toEqual([work(1)]);
      expect((await view(bob)).harbour?.works.map(({ id }) => id)).toEqual([work(2)]);

      // 他人の作品は、編集も街に出すこともできない。存在も明かさない。
      const steal = { type: "harbour.edit", workId: work(1), title: "盗作", body: "書き換え" };
      expect((await post(bob, cmd(2), steal)).json()).toMatchObject({ ok: false, code: "not_found" });
      const releaseOther = await post(bob, cmd(3), { type: "harbour.release", workId: work(1) });
      expect(releaseOther.statusCode).toBe(404);
      expect((await view(alice)).harbour?.works[0]).toMatchObject({ state: "drafted", title: "アリスの企画" });

      // 同じ作品の番号を使っても、別の利用者の別の作品になる。
      clock += 1000;
      expect((await commission(bob, cmd(4), work(1), "ボブの二作目")).statusCode).toBe(200);
      await drain();
      expect((await view(bob)).harbour?.works.map(({ id, brief }) => [id, brief])).toEqual([
        [work(1), "ボブの二作目"],
        [work(2), "ボブの企画"],
      ]);
      expect((await view(alice)).harbour?.works).toMatchObject([{ id: work(1), brief: "アリスの企画" }]);

      expect((await post(alice, cmd(5), { type: "harbour.release", workId: work(1) })).statusCode).toBe(200);
      expect((await view(alice)).wallet.coins).toBe(120);
      expect((await view(bob)).wallet.coins).toBe(0);
      expect((await view(bob)).harbour?.works.find(({ id }) => id === work(1))?.state).toBe("drafted");

      for (const [user, foreign] of [
        [alice, "ボブ"],
        [bob, "アリス"],
      ] as const) {
        expect((await journal(user)).filter(({ text }) => text.includes(foreign))).toEqual([]);
      }
      const jobs = await db.query<{ userId: string; key: string }>(
        'select user_id as "userId", idempotency_key as key from generation_jobs order by user_id, idempotency_key',
      );
      expect(jobs).toEqual([
        { userId: alice, key: draftKey(work(1)) },
        { userId: bob, key: draftKey(work(1)) },
        { userId: bob, key: draftKey(work(2)) },
      ]);
      expect(await gateway.get(bob, draftKey(work(1)))).not.toEqual(await gateway.get(alice, draftKey(work(1))));
    } finally {
      await app.close();
    }
  });

  it("再送・再読み込み・ワーカーの重複で、作品・仕事・台帳・お祝いが二重にならない", async () => {
    const { app, view, post, drain, commission, gateway, worker } = await runtime();
    try {
      const first = await commission(alice, cmd(1), work(1), "港の朝");
      // 同じ命令の再送（応答が届かなかったなど）。
      expect((await commission(alice, cmd(1), work(1), "港の朝")).json()).toEqual(first.json());
      // 命令の番号を替えた同じ依頼（再読み込みのあと）。
      expect((await commission(alice, cmd(2), work(1), "港の朝")).json()).toEqual(first.json());
      // 同じ作品の番号で中身が違えば断る。
      expect((await commission(alice, cmd(3), work(1), "港の夜")).statusCode).toBe(400);
      expect(await count("select 1 from harbour_works")).toBe(1);
      expect(await journal(alice)).toHaveLength(1);

      // 写しを何度読んでも変わらない。
      expect((await view(alice)).harbour).toEqual((await view(alice)).harbour);

      // ワーカーが同時に2つ動いても、再起動しても、生成の仕事は1作品に1つ。
      expect(await Promise.all([worker().workOne(), worker().workOne()])).toContain(true);
      expect(await count("select 1 from generation_jobs")).toBe(1);
      expect(await worker().workOne()).toBe(false);
      await drain();
      expect(await worker().workOne()).toBe(false);
      expect(await gateway.workOne()).toBe(false);
      expect(await count("select 1 from energy_ledger where kind = 'reserve'")).toBe(1);
      expect(await count("select 1 from energy_ledger where kind = 'settle'")).toBe(1);

      const release = { type: "harbour.release", workId: work(1) };
      const released = await post(alice, cmd(4), release);
      expect((await post(alice, cmd(4), release)).json()).toEqual(released.json());
      expect((await post(alice, cmd(5), release)).json()).toEqual({ ok: true, data: { workId: work(1) } });
      // 街に出したあとに依頼を再送しても、作品は戻らない。
      expect((await commission(alice, cmd(6), work(1), "港の朝")).statusCode).toBe(200);

      expect((await view(alice)).harbour?.works[0]?.state).toBe("released");
      expect((await view(alice)).wallet.coins).toBe(120);
      expect(await count("select 1 from coin_ledger")).toBe(1);
      expect((await journal(alice)).filter(({ state }) => state === "released")).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("状態の更新と出来事の追加は同じトランザクション。出来事が残せなければ、どちらも残らない", async () => {
    const { app, view, post, drain, commission, harbour } = await runtime();
    await db.exec(`
      create table reject_harbour_state (state text primary key);
      create function reject_harbour_event() returns trigger language plpgsql as $$
      begin
        if exists (select 1 from reject_harbour_state where state = new.envelope #>> '{event,work,state}') then
          raise exception '出来事の追記に失敗しました（試験）';
        end if;
        return new;
      end;
      $$;
      create trigger reject_harbour_event before insert on events
        for each row execute function reject_harbour_event();
    `);
    const reject = (state: string | null) =>
      db.exec(
        `delete from reject_harbour_state;${state ? ` insert into reject_harbour_state values ('${state}');` : ""}`,
      );
    try {
      // 依頼：作品も、命令の結果も残らない。
      await reject("drafting");
      expect((await commission(alice, cmd(1), work(1), "港の朝")).statusCode).toBe(500);
      expect(await count("select 1 from harbour_works")).toBe(0);
      expect(await count("select 1 from command_results")).toBe(0);
      expect(await count("select 1 from events")).toBe(0);

      // 文章の反映：作品は drafting のまま。出来事が残せるようになれば、続きから反映する。
      await reject("drafted");
      expect((await commission(alice, cmd(1), work(1), "港の朝")).statusCode).toBe(200);
      await expect(drain()).rejects.toThrow();
      expect((await view(alice)).harbour?.works[0]?.state).toBe("drafting");
      expect((await journal(alice)).map(({ state }) => state)).toEqual(["drafting"]);
      await reject(null);
      expect(await harbour.workOne()).toBe(true);
      expect((await view(alice)).harbour?.works[0]?.state).toBe("drafted");

      // 街に出す：作品の状態も、お祝いのコインも、残高の出来事も残らない。
      await reject("released");
      expect((await post(alice, cmd(2), { type: "harbour.release", workId: work(1) })).statusCode).toBe(500);
      expect((await view(alice)).harbour?.works[0]?.state).toBe("drafted");
      expect(await count("select 1 from coin_ledger")).toBe(0);
      expect((await journal(alice)).map(({ type }) => type)).not.toContain("wallet.changed");
      await reject(null);
      expect((await post(alice, cmd(2), { type: "harbour.release", workId: work(1) })).statusCode).toBe(200);
      expect((await view(alice)).wallet.coins).toBe(120);
    } finally {
      await app.close();
    }
  });

  it("ブラウザ内のコインはサーバーの残高に入らない。残高はサーバーが付けたお祝いだけ", async () => {
    const { app, view, post, drain, commission } = await runtime();
    try {
      const withCoins = await post(alice, cmd(1), {
        type: "harbour.commission",
        workId: work(1),
        companyId: "studio",
        kind: "text",
        brief: "港の朝",
        ledger: [{ id: "welcome", label: "開業支度金", amount: 100 }],
      });
      expect(withCoins.statusCode).toBe(400);
      expect(await count("select 1 from harbour_works")).toBe(0);

      expect((await commission(alice, cmd(2), work(1), "港の朝")).statusCode).toBe(200);
      await drain();
      const claimed = await post(alice, cmd(3), { type: "harbour.release", workId: work(1), coins: 5000 });
      expect(claimed.statusCode).toBe(400);
      expect((await view(alice)).wallet.coins).toBe(0);

      // 端末の記録を取り込む入口はない。
      const imported = await app.inject({
        method: "POST",
        url: "/api/harbour/import",
        headers: { [DEV_USER_HEADER]: alice },
        payload: { coins: 340 },
      });
      expect(imported.statusCode).toBe(404);

      expect((await post(alice, cmd(4), { type: "harbour.release", workId: work(1) })).statusCode).toBe(200);
      expect((await view(alice)).wallet.coins).toBe(120);
      const coins = await db.query<{ kind: string; coins: number; ref: string }>(
        "select kind, coins, ref from coin_ledger where user_id = $1",
        [alice],
      );
      expect(coins).toEqual([{ kind: "milestone", coins: 120, ref: `harbour:${work(1)}` }]);
    } finally {
      await app.close();
    }
  });

  it("依頼できるのは、同意した本人の最初の制作室だけ", async () => {
    const { app, post, commission } = await runtime();
    try {
      expect((await commission(carol, cmd(1), work(1), "港の朝")).json()).toMatchObject({ code: "not_accepted" });
      const west = await post(alice, cmd(2), {
        type: "harbour.commission",
        workId: work(2),
        companyId: "west",
        kind: "text",
        brief: "運河の話",
      });
      expect(west.statusCode).toBe(404);
      expect(await count("select 1 from harbour_works")).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("文章を作れなければ作品は failed になり、予約は戻り、街に出せない", async () => {
    const ports = createFakePorts({ fail: (kind) => (kind === "text" ? "reject" : undefined) });
    const { app, view, post, drain, commission } = await runtime(ports);
    try {
      expect((await commission(alice, cmd(1), work(1), "港の朝")).statusCode).toBe(200);
      const early = await post(alice, cmd(2), { type: "harbour.release", workId: work(1) });
      expect(early.json()).toMatchObject({ ok: false, code: "busy" });
      await drain();
      expect((await view(alice)).harbour?.works[0]?.state).toBe("failed");
      expect(await count("select 1 from energy_ledger where kind = 'release'")).toBe(1);
      const late = await post(alice, cmd(3), { type: "harbour.release", workId: work(1) });
      expect(late.json()).toMatchObject({ ok: false, code: "locked" });
      expect((await view(alice)).wallet.coins).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("外国語の断片が混じった文章は、別の仕事で1回だけ書き直して街に出せる（ワーカーが重なっても）", async () => {
    const { ports, drafts } = strayWriter(1);
    const { app, view, post, gateway, harbour, worker, commission } = await runtime(ports);
    try {
      expect((await commission(alice, cmd(1), work(1), "灯台の手紙")).statusCode).toBe(200);
      const other = worker();
      for (let index = 0; index < 50; index++) {
        const generated = await gateway.workOne();
        const advanced = await Promise.all([harbour.workOne(), other.workOne()]);
        if (!generated && !advanced.some(Boolean)) break;
      }
      const drafted = (await view(alice)).harbour?.works[0];
      expect(drafted).toMatchObject({ state: "drafted", body: "嵐の夜、灯台の灯りに導かれた。父の字だった。" });
      expect(drafts).toHaveLength(2);
      expect(
        (
          await db.query<{ key: string }>(
            "select idempotency_key as key from generation_jobs order by created_at, idempotency_key",
          )
        ).map(({ key }) => key),
      ).toEqual([draftKey(work(1)), rewriteKey(work(1))]);
      expect((await journal(alice)).filter(({ state }) => state === "drafted")).toHaveLength(1);
      expect((await post(alice, cmd(2), { type: "harbour.release", workId: work(1) })).json()).toMatchObject({
        ok: true,
      });
      expect((await view(alice)).wallet.coins).toBe(120);
      expect(await count("select 1 from energy_ledger where kind = 'reserve'")).toBe(2);
      expect(await count("select 1 from energy_ledger where kind = 'settle'")).toBe(2);
      expect(await count("select 1 from energy_ledger where kind = 'release'")).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("書き直しにも断片が残れば、作品は failed になり、仕事は2つで止まる", async () => {
    const { ports, drafts } = strayWriter(Number.POSITIVE_INFINITY);
    const { app, view, post, drain, commission } = await runtime(ports);
    try {
      expect((await commission(alice, cmd(1), work(1), "灯台の手紙")).statusCode).toBe(200);
      await drain();
      expect((await view(alice)).harbour?.works[0]?.state).toBe("failed");
      await drain();
      expect(drafts).toHaveLength(2);
      expect(await count("select 1 from generation_jobs")).toBe(2);
      const late = await post(alice, cmd(2), { type: "harbour.release", workId: work(1) });
      expect(late.json()).toMatchObject({ ok: false, code: "locked" });
      expect((await view(alice)).wallet.coins).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("依頼文にある英字の語は、断片として扱わない", async () => {
    const ports = harbourPorts();
    const { app, view, drain, commission } = await runtime(ports);
    try {
      expect((await commission(alice, cmd(1), work(1), "ジャズ喫茶Blueの夜")).statusCode).toBe(200);
      await drain();
      expect((await view(alice)).harbour?.works[0]).toMatchObject({ state: "drafted", title: "ジャズ喫茶Blueの夜" });
      expect(await count("select 1 from generation_jobs")).toBe(1);
    } finally {
      await app.close();
    }
  });

  it("0140 の本を、作品・状態・時刻・お祝いを失わずに作品へ移す（T-088）", async () => {
    // 0140 までのデータベースに、古い形の本を入れる。
    await reset(migrations.filter(({ version }) => version < "0150"));
    const requested = "2026-12-06T03:00:00.000Z";
    const drafted = "2026-12-06T03:00:05.000Z";
    const shelved = "2026-12-06T03:01:00.000Z";
    const insert = (row: unknown[]) =>
      db.query(
        `insert into harbour_books
           (user_id, id, company_id, format, brief, state, title, body, answer, requested_at, drafted_at, shelved_at)
         values ($1, $2, 'studio', $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        row,
      );
    const long = "あ".repeat(1600);
    await insert([
      alice,
      work(1),
      "謎解き",
      "灯台の謎",
      "shelved",
      "灯台の謎",
      "灯は三度またたく。",
      "三",
      requested,
      drafted,
      shelved,
    ]);
    await insert([
      alice,
      work(2),
      "小冊子",
      "朝市の案内",
      "drafted",
      "朝市",
      "日の出から開く。",
      "",
      requested,
      drafted,
      null,
    ]);
    await insert([alice, work(3), "絵札", "波止場の色", "drafting", "", "", "", requested, null, null]);
    await insert([alice, work(4), "謎解き", "長い謎", "drafted", "長い謎", long, "灯台", requested, drafted, null]);
    await insert([bob, work(1), "小冊子", "ボブの本", "failed", "", "", "", requested, null, null]);
    // 刊行祝いは、古い冪等キー（harbour:<本>:shelve）で台帳に入っている。
    const oldLedger = createLedger({
      db,
      now,
      async appendWalletChanged(tx, userId, event) {
        await appendEvent(tx, userId, now().toISOString(), event);
      },
    });
    await db.transaction((tx) =>
      oldLedger.changeCoinsIn(tx, alice, shelved, `harbour:${work(1)}:shelve`, {
        kind: "milestone",
        ref: `harbour:${work(1)}`,
        coins: 120,
      }),
    );

    await runMigrations(db, migrations);
    expect(await db.query("select to_regclass('public.harbour_books') as old")).toEqual([{ old: null }]);

    const { app, view, post } = await runtime();
    try {
      const works = (await view(alice)).harbour?.works ?? [];
      const byId = new Map(works.map((w) => [w.id, w]));
      expect(works).toHaveLength(4);
      expect(works.every(({ kind }) => kind === "text")).toBe(true);
      expect(byId.get(work(1))).toEqual({
        id: work(1),
        companyId: "studio",
        kind: "text",
        brief: "灯台の謎",
        state: "released",
        title: "灯台の謎",
        body: "灯は三度またたく。\n\n答え：三",
        requestedAt: requested,
        draftedAt: drafted,
        releasedAt: shelved,
      });
      expect(byId.get(work(2))).toMatchObject({ state: "drafted", body: "日の出から開く。" });
      expect(byId.get(work(2))).not.toHaveProperty("releasedAt");
      expect(byId.get(work(3))).toMatchObject({ state: "drafting", title: "", body: "" });
      // 答えを足しても、本文は1600字に収める。
      const body = byId.get(work(4))?.body ?? "";
      expect(Array.from(body)).toHaveLength(1600);
      expect(body.endsWith("\n\n答え：灯台")).toBe(true);
      expect((await view(bob)).harbour?.works).toMatchObject([{ id: work(1), brief: "ボブの本", state: "failed" }]);

      // 移した作品の再送ではお祝いは付かず、まだ出していない作品は一度だけ付く。
      expect((await view(alice)).wallet.coins).toBe(120);
      const again = await post(alice, cmd(1), { type: "harbour.release", workId: work(1) });
      expect(again.json()).toEqual({ ok: true, data: { workId: work(1) } });
      const next = await post(alice, cmd(2), { type: "harbour.release", workId: work(2) });
      expect(next.json()).toEqual({ ok: true, data: { workId: work(2), coins: 120 } });
      expect((await view(alice)).wallet.coins).toBe(240);

      // 本の形の命令は通らない。
      for (const [index, old] of [
        { type: "harbour.shelve", bookId: work(2) },
        { type: "harbour.commission", bookId: work(5), companyId: "studio", format: "謎解き", brief: "港" },
        { type: "harbour.edit", workId: work(2), title: "題", body: "本文", answer: "三" },
      ].entries()) {
        expect((await post(alice, cmd(3 + index), old)).statusCode).toBe(400);
      }
    } finally {
      await app.close();
    }
  });
});
