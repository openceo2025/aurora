import { fileURLToPath } from "node:url";
import { HarbourBookId, UserId, WorldView, type Ports } from "@aurora/contracts";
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
const book = (n: number) => HarbourBookId.parse(uuid("81818181", n));
const cmd = (n: number) => uuid("c0c0c0c0", n);

function harbourPorts(): Ports {
  const ports = createFakePorts({ costMicroUsd: 3 });
  ports.text.house = localHarbourWriter(ports.text.house);
  return ports;
}

/** 最初の dirty 回は、英字の断片と中国語の字が混じった原稿を返す書き手（T-084 の実AIの原稿に混じったもの）。 */
function strayWriter(dirty: number) {
  const ports = createFakePorts({ costMicroUsd: 3 });
  const drafts: string[] = [];
  ports.text.house = {
    async *stream(input) {
      if (!input.system.includes(harbourDraftMarker)) throw new Error("港の原稿だけを書く書き手です。");
      drafts.push(input.system);
      const body =
        drafts.length <= dirty
          ? "嵐の夜、stampa灯台の灯りに導かれた。父亲の字だった。"
          : "嵐の夜、灯台の灯りに導かれた。父の字だった。";
      yield {
        type: "done",
        text: JSON.stringify({ title: "灯台の手紙", body, answer: "" }),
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
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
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
    const worker = () => createHarbour({ db, ledger, generation: gateway, storage: ports.storage, model: "fake", now });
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
    const commission = (user: UserId, commandId: string, bookId: string, brief: string, format = "小冊子") =>
      post(user, commandId, { type: "harbour.commission", bookId, companyId: "studio", format, brief });
    return { app, ledger, gateway, harbour, worker, post, view, drain, commission };
  }

  async function journal(user: UserId) {
    return db.query<{ type: string; state: string | null; text: string }>(
      `select envelope #>> '{event,type}' as type, envelope #>> '{event,book,state}' as state, envelope::text as text
       from events where user_id = $1 order by seq`,
      [user],
    );
  }
  async function count(sql: string, params: unknown[] = []) {
    const [row] = await db.query<{ n: string }>(`select count(*)::text as n from (${sql}) t`, params);
    return Number(row?.n);
  }

  it("一人のアカウントで、依頼→原稿→編集→刊行をHTTPで通す", async () => {
    const { app, view, post, drain, commission } = await runtime();
    try {
      const reply = await commission(alice, cmd(1), book(1), "灯台の謎を作って", "謎解き");
      expect(reply.statusCode).toBe(200);
      expect(reply.json()).toEqual({ ok: true, data: { bookId: book(1) } });
      expect((await view(alice)).harbour?.books).toMatchObject([{ id: book(1), state: "drafting", title: "" }]);

      await drain();
      const drafted = (await view(alice)).harbour?.books[0];
      expect(drafted).toMatchObject({ state: "drafted", title: "灯台の謎を作って", answer: "三" });
      expect(drafted?.body).toContain("灯台の謎を作って");
      expect(drafted?.draftedAt).toBe(new Date(start).toISOString());

      clock += 60_000;
      const edit = {
        type: "harbour.edit",
        bookId: book(1),
        title: "三度の灯",
        body: "灯は三度またたく。",
        answer: "三",
      };
      expect((await post(alice, cmd(2), edit)).statusCode).toBe(200);
      const shelved = await post(alice, cmd(3), { type: "harbour.shelve", bookId: book(1) });
      expect(shelved.json()).toEqual({ ok: true, data: { bookId: book(1), coins: 120 } });

      const after = await view(alice);
      expect(after.harbour?.books).toMatchObject([{ state: "shelved", title: "三度の灯", body: "灯は三度またたく。" }]);
      expect(after.harbour?.books[0]?.shelvedAt).toBe(now().toISOString());
      expect(after.wallet).toMatchObject({ coins: 120, milliEnergy: 0 });

      const events = await journal(alice);
      expect(events.map(({ type, state }) => (state ? `${type}:${state}` : type))).toEqual([
        "harbour.book_changed:drafting",
        "harbour.book_changed:drafted",
        "harbour.book_changed:drafted",
        "wallet.changed",
        "harbour.book_changed:shelved",
      ]);
      // 原稿の生成は関門を通り、予約0Eで、原価を台帳に記録する。
      const energy = await db.query<{ kind: string; milliEnergy: number; cost: number | null }>(
        `select kind, milli_energy as "milliEnergy", cost_micro_usd as cost from energy_ledger
         where user_id = $1 order by position`,
        [alice],
      );
      expect(energy.map(({ kind, milliEnergy }) => [kind, milliEnergy])).toEqual([
        ["reserve", 0],
        ["settle", 0],
      ]);
      expect(energy[1]?.cost).toBeGreaterThan(0);
    } finally {
      await app.close();
    }
  });

  it("2つのアカウントで、本・出来事・生成の仕事・残高が交差しない", async () => {
    const { app, view, post, drain, commission, gateway } = await runtime();
    try {
      expect((await commission(alice, cmd(1), book(1), "アリスの企画")).statusCode).toBe(200);
      expect((await commission(bob, cmd(1), book(2), "ボブの企画")).statusCode).toBe(200);
      await drain();

      expect((await view(alice)).harbour?.books.map(({ id }) => id)).toEqual([book(1)]);
      expect((await view(bob)).harbour?.books.map(({ id }) => id)).toEqual([book(2)]);

      // 他人の本は、編集も刊行もできない。存在も明かさない。
      const steal = { type: "harbour.edit", bookId: book(1), title: "盗作", body: "書き換え", answer: "" };
      expect((await post(bob, cmd(2), steal)).json()).toMatchObject({ ok: false, code: "not_found" });
      const shelveOther = await post(bob, cmd(3), { type: "harbour.shelve", bookId: book(1) });
      expect(shelveOther.statusCode).toBe(404);
      expect((await view(alice)).harbour?.books[0]).toMatchObject({ state: "drafted", title: "アリスの企画" });

      // 同じ本の番号を使っても、別の利用者の別の本になる。
      clock += 1000;
      expect((await commission(bob, cmd(4), book(1), "ボブの二作目", "絵札")).statusCode).toBe(200);
      await drain();
      expect((await view(bob)).harbour?.books.map(({ id, brief }) => [id, brief])).toEqual([
        [book(1), "ボブの二作目"],
        [book(2), "ボブの企画"],
      ]);
      expect((await view(alice)).harbour?.books).toMatchObject([{ id: book(1), brief: "アリスの企画" }]);

      expect((await post(alice, cmd(5), { type: "harbour.shelve", bookId: book(1) })).statusCode).toBe(200);
      expect((await view(alice)).wallet.coins).toBe(120);
      expect((await view(bob)).wallet.coins).toBe(0);
      expect((await view(bob)).harbour?.books.find(({ id }) => id === book(1))?.state).toBe("drafted");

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
        { userId: alice, key: draftKey(book(1)) },
        { userId: bob, key: draftKey(book(1)) },
        { userId: bob, key: draftKey(book(2)) },
      ]);
      expect(await gateway.get(bob, draftKey(book(1)))).not.toEqual(await gateway.get(alice, draftKey(book(1))));
    } finally {
      await app.close();
    }
  });

  it("再送・再読み込み・ワーカーの重複で、本・仕事・台帳・刊行が二重にならない", async () => {
    const { app, view, post, drain, commission, gateway, worker } = await runtime();
    try {
      const first = await commission(alice, cmd(1), book(1), "港の朝");
      // 同じ命令の再送（応答が届かなかったなど）。
      expect((await commission(alice, cmd(1), book(1), "港の朝")).json()).toEqual(first.json());
      // 命令の番号を替えた同じ依頼（再読み込みのあと）。
      expect((await commission(alice, cmd(2), book(1), "港の朝")).json()).toEqual(first.json());
      // 同じ本の番号で中身が違えば断る。
      expect((await commission(alice, cmd(3), book(1), "港の夜")).statusCode).toBe(400);
      expect(await count("select 1 from harbour_books")).toBe(1);
      expect(await journal(alice)).toHaveLength(1);

      // 写しを何度読んでも変わらない。
      expect((await view(alice)).harbour).toEqual((await view(alice)).harbour);

      // ワーカーが同時に2つ動いても、再起動しても、生成の仕事は1冊に1つ。
      expect(await Promise.all([worker().workOne(), worker().workOne()])).toContain(true);
      expect(await count("select 1 from generation_jobs")).toBe(1);
      expect(await worker().workOne()).toBe(false);
      await drain();
      expect(await worker().workOne()).toBe(false);
      expect(await gateway.workOne()).toBe(false);
      expect(await count("select 1 from energy_ledger where kind = 'reserve'")).toBe(1);
      expect(await count("select 1 from energy_ledger where kind = 'settle'")).toBe(1);

      const shelve = { type: "harbour.shelve", bookId: book(1) };
      const shelved = await post(alice, cmd(4), shelve);
      expect((await post(alice, cmd(4), shelve)).json()).toEqual(shelved.json());
      expect((await post(alice, cmd(5), shelve)).json()).toEqual({ ok: true, data: { bookId: book(1) } });
      // 刊行のあとに依頼を再送しても、本は戻らない。
      expect((await commission(alice, cmd(6), book(1), "港の朝")).statusCode).toBe(200);

      expect((await view(alice)).harbour?.books[0]?.state).toBe("shelved");
      expect((await view(alice)).wallet.coins).toBe(120);
      expect(await count("select 1 from coin_ledger")).toBe(1);
      expect((await journal(alice)).filter(({ state }) => state === "shelved")).toHaveLength(1);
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
        if exists (select 1 from reject_harbour_state where state = new.envelope #>> '{event,book,state}') then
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
      // 依頼：本も、命令の結果も残らない。
      await reject("drafting");
      expect((await commission(alice, cmd(1), book(1), "港の朝")).statusCode).toBe(500);
      expect(await count("select 1 from harbour_books")).toBe(0);
      expect(await count("select 1 from command_results")).toBe(0);
      expect(await count("select 1 from events")).toBe(0);

      // 原稿の反映：本は drafting のまま。出来事が残せるようになれば、続きから反映する。
      await reject("drafted");
      expect((await commission(alice, cmd(1), book(1), "港の朝")).statusCode).toBe(200);
      await expect(drain()).rejects.toThrow();
      expect((await view(alice)).harbour?.books[0]?.state).toBe("drafting");
      expect((await journal(alice)).map(({ state }) => state)).toEqual(["drafting"]);
      await reject(null);
      expect(await harbour.workOne()).toBe(true);
      expect((await view(alice)).harbour?.books[0]?.state).toBe("drafted");

      // 刊行：本の状態も、刊行祝いのコインも、残高の出来事も残らない。
      await reject("shelved");
      expect((await post(alice, cmd(2), { type: "harbour.shelve", bookId: book(1) })).statusCode).toBe(500);
      expect((await view(alice)).harbour?.books[0]?.state).toBe("drafted");
      expect(await count("select 1 from coin_ledger")).toBe(0);
      expect((await journal(alice)).map(({ type }) => type)).not.toContain("wallet.changed");
      await reject(null);
      expect((await post(alice, cmd(2), { type: "harbour.shelve", bookId: book(1) })).statusCode).toBe(200);
      expect((await view(alice)).wallet.coins).toBe(120);
    } finally {
      await app.close();
    }
  });

  it("ブラウザ内のコインはサーバーの残高に入らない。残高はサーバーが付けた刊行祝いだけ", async () => {
    const { app, view, post, drain, commission } = await runtime();
    try {
      const withCoins = await post(alice, cmd(1), {
        type: "harbour.commission",
        bookId: book(1),
        companyId: "studio",
        format: "小冊子",
        brief: "港の朝",
        ledger: [{ id: "welcome", label: "開業支度金", amount: 100 }],
      });
      expect(withCoins.statusCode).toBe(400);
      expect(await count("select 1 from harbour_books")).toBe(0);

      expect((await commission(alice, cmd(2), book(1), "港の朝")).statusCode).toBe(200);
      await drain();
      const claimed = await post(alice, cmd(3), { type: "harbour.shelve", bookId: book(1), coins: 5000 });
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

      expect((await post(alice, cmd(4), { type: "harbour.shelve", bookId: book(1) })).statusCode).toBe(200);
      expect((await view(alice)).wallet.coins).toBe(120);
      const coins = await db.query<{ kind: string; coins: number; ref: string }>(
        "select kind, coins, ref from coin_ledger where user_id = $1",
        [alice],
      );
      expect(coins).toEqual([{ kind: "milestone", coins: 120, ref: `harbour:${book(1)}` }]);
    } finally {
      await app.close();
    }
  });

  it("依頼できるのは、同意した本人の最初の制作室だけ", async () => {
    const { app, post, commission } = await runtime();
    try {
      expect((await commission(carol, cmd(1), book(1), "港の朝")).json()).toMatchObject({ code: "not_accepted" });
      const west = await post(alice, cmd(2), {
        type: "harbour.commission",
        bookId: book(2),
        companyId: "west",
        format: "小冊子",
        brief: "運河の話",
      });
      expect(west.statusCode).toBe(404);
      expect(await count("select 1 from harbour_books")).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("原稿を作れなければ本は failed になり、予約は戻り、刊行できない", async () => {
    const ports = createFakePorts({ fail: (kind) => (kind === "text" ? "reject" : undefined) });
    const { app, view, post, drain, commission } = await runtime(ports);
    try {
      expect((await commission(alice, cmd(1), book(1), "港の朝")).statusCode).toBe(200);
      const early = await post(alice, cmd(2), { type: "harbour.shelve", bookId: book(1) });
      expect(early.json()).toMatchObject({ ok: false, code: "busy" });
      await drain();
      expect((await view(alice)).harbour?.books[0]?.state).toBe("failed");
      expect(await count("select 1 from energy_ledger where kind = 'release'")).toBe(1);
      const late = await post(alice, cmd(3), { type: "harbour.shelve", bookId: book(1) });
      expect(late.json()).toMatchObject({ ok: false, code: "locked" });
      expect((await view(alice)).wallet.coins).toBe(0);
    } finally {
      await app.close();
    }
  });

  it("外国語の断片が混じった原稿は、別の仕事で1回だけ書き直して刊行できる（ワーカーが重なっても）", async () => {
    const { ports, drafts } = strayWriter(1);
    const { app, view, post, gateway, harbour, worker, commission } = await runtime(ports);
    try {
      expect((await commission(alice, cmd(1), book(1), "灯台の手紙")).statusCode).toBe(200);
      const other = worker();
      for (let index = 0; index < 50; index++) {
        const generated = await gateway.workOne();
        const advanced = await Promise.all([harbour.workOne(), other.workOne()]);
        if (!generated && !advanced.some(Boolean)) break;
      }
      const drafted = (await view(alice)).harbour?.books[0];
      expect(drafted).toMatchObject({ state: "drafted", body: "嵐の夜、灯台の灯りに導かれた。父の字だった。" });
      expect(drafts).toHaveLength(2);
      expect(
        (
          await db.query<{ key: string }>(
            "select idempotency_key as key from generation_jobs order by created_at, idempotency_key",
          )
        ).map(({ key }) => key),
      ).toEqual([draftKey(book(1)), rewriteKey(book(1))]);
      expect((await journal(alice)).filter(({ state }) => state === "drafted")).toHaveLength(1);
      expect((await post(alice, cmd(2), { type: "harbour.shelve", bookId: book(1) })).json()).toMatchObject({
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

  it("書き直しにも断片が残れば、本は failed になり、仕事は2つで止まる", async () => {
    const { ports, drafts } = strayWriter(Number.POSITIVE_INFINITY);
    const { app, view, post, drain, commission } = await runtime(ports);
    try {
      expect((await commission(alice, cmd(1), book(1), "灯台の手紙")).statusCode).toBe(200);
      await drain();
      expect((await view(alice)).harbour?.books[0]?.state).toBe("failed");
      await drain();
      expect(drafts).toHaveLength(2);
      expect(await count("select 1 from generation_jobs")).toBe(2);
      const late = await post(alice, cmd(2), { type: "harbour.shelve", bookId: book(1) });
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
      expect((await commission(alice, cmd(1), book(1), "ジャズ喫茶Blueの夜")).statusCode).toBe(200);
      await drain();
      expect((await view(alice)).harbour?.books[0]).toMatchObject({ state: "drafted", title: "ジャズ喫茶Blueの夜" });
      expect(await count("select 1 from generation_jobs")).toBe(1);
    } finally {
      await app.close();
    }
  });
});
