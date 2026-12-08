import { fileURLToPath } from "node:url";
import {
  HarbourConsultId,
  HarbourTurnId,
  HarbourWorkId,
  UserId,
  WorldView,
  type TextPort,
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
import { ProviderRejected } from "../providers/errors.ts";
import { foreignFix, harbourConsultMarker, type ConsultMaterial } from "./consult-prompt.ts";
import { retalkKey, talkKey } from "./consult.ts";
import { createHarbour, localHarbourStaff, localHarbourWriter } from "./index.ts";

const config = loadConfig({ NODE_ENV: "test" });
const start = Date.parse("2026-12-08T03:00:00.000Z");
let clock = start;
const now = () => new Date(clock);
const alice = UserId.parse("aaaaaaaa-0000-4000-8000-0000000000a1");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-0000000000b2");
const uuid = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const consult = (n: number) => HarbourConsultId.parse(uuid("91919191", n));
const turn = (n: number) => HarbourTurnId.parse(uuid("92929292", n));
const work = (n: number) => HarbourWorkId.parse(uuid("81818181", n));
const cmd = (n: number) => uuid("c0c0c0c0", n);
const usage = { costMicroUsd: 2 };

type Answer = object | string | ((material: ConsultMaterial, call: number) => object | string);

/** 相談の依頼にだけ、決まった返事を返す社員。作品の文章は、模擬の書き手に渡す。 */
function scriptedStaff(answer: Answer, next: TextPort) {
  const materials: ConsultMaterial[] = [];
  const port: TextPort = {
    async *stream(input, context) {
      const message = input.messages.at(-1)?.content;
      if (!input.system.includes(harbourConsultMarker) || typeof message !== "string") {
        yield* next.stream(input, context);
        return;
      }
      const material = JSON.parse(message) as ConsultMaterial;
      materials.push(material);
      const value = typeof answer === "function" ? answer(material, materials.length) : answer;
      yield { type: "done", text: typeof value === "string" ? value : JSON.stringify(value), usage };
    },
  };
  return { port, materials };
}

describe("港の社員との相談（T-091）", () => {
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
        `consult-${index}`,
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

  async function runtime({ staff }: { staff?: TextPort } = {}) {
    const ports = createFakePorts({ costMicroUsd: 3 });
    const writer = localHarbourWriter(ports.text.house);
    ports.text.house = staff ?? localHarbourStaff(writer);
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
    const harbour = createHarbour({
      db,
      ledger,
      generation: gateway,
      storage: ports.storage,
      model: "fake",
      now,
    });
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
    const post = async (user: UserId, commandId: string, command: object) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/command",
        headers: { [DEV_USER_HEADER]: user },
        payload: { commandId, command },
      });
      const result = response.json<{ ok: boolean; code?: string; message?: string; data?: object }>();
      expect(response.statusCode).toBe(result.ok ? 200 : result.code === "not_found" ? 404 : 400);
      return result;
    };
    const talk = (user: UserId, commandId: string, consultId: string, turnId: string, text: string) =>
      post(user, commandId, { type: "harbour.talk", consultId, turnId, companyId: "studio", text });
    const accept = (user: UserId, commandId: string, consultId: string, workId: string) =>
      post(user, commandId, { type: "harbour.accept_plan", consultId, workId });
    const view = async (user: UserId) => {
      const response = await app.inject({ method: "GET", url: "/api/view", headers: { [DEV_USER_HEADER]: user } });
      expect(response.statusCode).toBe(200);
      return WorldView.parse(response.json());
    };
    const consultOf = async (user: UserId, id: string) =>
      (await view(user)).harbour?.consults.find((entry) => entry.id === id);
    const drain = async () => {
      for (let index = 0; index < 50; index++) {
        const generated = await gateway.workOne();
        const advanced = await harbour.workOne();
        if (!generated && !advanced) return;
      }
      throw new Error("港の処理が止まりませんでした。");
    };
    return { app, gateway, harbour, post, talk, accept, view, consultOf, drain };
  }

  /** 本人の出来事を、JSON の文字列で。 */
  async function journal(user: UserId) {
    const rows = await db.query<{ text: string }>(
      "select envelope::text as text from events where user_id = $1 order by seq",
      [user],
    );
    return rows.map(({ text }) => text).join("\n");
  }
  async function turnRows(user: UserId) {
    return db.query<{ state: string; say: string }>(
      "select state, say from harbour_consult_turns where user_id = $1 order by said_at, seq",
      [user],
    );
  }

  it("話す→質問に答える→企画を受ける→作品の文章ができる→街に出す、をHTTPで通す", async () => {
    const { app, talk, accept, post, view, consultOf, drain } = await runtime();
    try {
      expect(await talk(alice, cmd(1), consult(1), turn(1), "灯台の朝を伝える文章を作りたい")).toEqual({
        ok: true,
        data: { consultId: consult(1), turnId: turn(1) },
      });
      // 返事を待つ間は、発言の文を写しに入れない。写しには、返事まで済んだ発言だけを入れる。
      expect(await consultOf(alice, consult(1))).toMatchObject({ state: "waiting", exchanges: [] });

      await drain();
      const asked = await consultOf(alice, consult(1));
      expect(asked).toMatchObject({
        state: "open",
        exchanges: [
          {
            id: turn(1),
            say: "灯台の朝を伝える文章を作りたい",
            question: { options: ["自分のため", "大切な人へ"], recommended: "大切な人へ" },
          },
        ],
      });
      expect(asked?.exchanges[0]?.reply).toContain("AIの社員");

      clock += 30_000;
      await talk(alice, cmd(2), consult(1), turn(2), "おまかせ");
      await drain();
      const planned = await consultOf(alice, consult(1));
      expect(planned?.exchanges[1]).toMatchObject({
        say: "おまかせ",
        plan: { title: "灯台の朝を伝える文章を作りたい" },
      });
      expect(planned?.exchanges[1]?.question).toBeUndefined();

      clock += 30_000;
      expect(await accept(alice, cmd(3), consult(1), work(1))).toEqual({
        ok: true,
        data: { consultId: consult(1), workId: work(1) },
      });
      const commissioned = await view(alice);
      expect(commissioned.harbour?.consults[0]).toMatchObject({ state: "commissioned", workId: work(1) });
      expect(commissioned.harbour?.works[0]).toMatchObject({
        id: work(1),
        kind: "text",
        state: "drafting",
        brief: expect.stringMatching(/^灯台の朝を伝える文章を作りたい\n/u),
      });

      await drain();
      expect((await view(alice)).harbour?.works[0]).toMatchObject({ state: "drafted" });
      expect(await post(alice, cmd(4), { type: "harbour.release", workId: work(1) })).toEqual({
        ok: true,
        data: { workId: work(1), coins: 120 },
      });
      expect((await view(alice)).wallet).toMatchObject({ coins: 120 });

      // 企画で頼んだあとの再送は、同じ作品なら何も足さない。別の作品の番号は断る。
      expect(await accept(alice, cmd(5), consult(1), work(1))).toMatchObject({ ok: true });
      expect(await accept(alice, cmd(6), consult(1), work(2))).toMatchObject({ ok: false, code: "invalid" });
      expect(await talk(alice, cmd(7), consult(1), turn(3), "もう一つ")).toMatchObject({ ok: false, code: "locked" });
      expect((await view(alice)).harbour?.works).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("同じ発言の再送は1回として扱い、返事を待つ間の次の発言と、別の会社は断る", async () => {
    const { app, talk, post, gateway, consultOf, drain } = await runtime();
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "港の案内を作りたい");
      expect(await talk(alice, cmd(2), consult(1), turn(1), "港の案内を作りたい")).toMatchObject({ ok: true });
      expect(await talk(alice, cmd(3), consult(1), turn(1), "別の話")).toMatchObject({ ok: false, code: "invalid" });
      expect(await talk(alice, cmd(4), consult(1), turn(2), "続き")).toMatchObject({
        ok: false,
        code: "busy",
        message: "社員が返事を考えています。返事を待ってください。",
      });
      const elsewhere = { type: "harbour.talk", consultId: consult(2), turnId: turn(9), companyId: "west", text: "港" };
      expect(await post(alice, cmd(5), elsewhere)).toMatchObject({ ok: false, code: "not_found" });
      await drain();
      expect(await turnRows(alice)).toEqual([{ state: "answered", say: "港の案内を作りたい" }]);
      expect(await gateway.get(alice, talkKey(consult(1), turn(1)))).toMatchObject({ result: { ok: true } });
      expect((await consultOf(alice, consult(1)))?.exchanges).toHaveLength(1);
      // 返事のあとなら、次の発言を受ける。
      expect(await talk(alice, cmd(6), consult(1), turn(2), "続き")).toMatchObject({ ok: true });
    } finally {
      await app.close();
    }
  });

  it("2つのアカウントで、相談・出来事が交差しない。他人の相談の企画は受けられない", async () => {
    const { app, talk, accept, view, drain } = await runtime();
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "アリスの秘密の相談");
      await drain();
      await talk(alice, cmd(2), consult(1), turn(2), "おまかせ");
      await drain();
      expect(await accept(bob, cmd(3), consult(1), work(1))).toMatchObject({ ok: false, code: "not_found" });
      // 同じ番号でも、ボブの相談は別のもの。
      await talk(bob, cmd(4), consult(1), turn(1), "ボブの相談");
      await drain();
      const bobs = (await view(bob)).harbour?.consults;
      expect(bobs).toHaveLength(1);
      expect(bobs?.[0]?.exchanges.map(({ say }) => say)).toEqual(["ボブの相談"]);
      expect(await journal(bob)).not.toContain("アリスの秘密");
      expect((await view(alice)).harbour?.consults[0]?.exchanges).toHaveLength(2);
    } finally {
      await app.close();
    }
  });

  it("質問は1つの相談で1回まで。勧めた物は記録し、同じ物は二度勧めない", async () => {
    const question = { text: "どんな雰囲気に？", options: ["明るく", "しっとり"], recommended: "明るく" };
    const { port, materials } = scriptedStaff(
      { reply: "アプリはパソコンで作れますが、まだ港にありません。", question, suggest: "computer" },
      createFakePorts().text.house,
    );
    const { app, talk, consultOf, drain } = await runtime({ staff: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "家計簿のアプリが欲しい");
      await drain();
      await talk(alice, cmd(2), consult(1), turn(2), "明るく");
      await drain();
      const exchanges = (await consultOf(alice, consult(1)))?.exchanges;
      expect(exchanges?.map(({ question: asked, suggest }) => [Boolean(asked), suggest])).toEqual([
        [true, "computer"],
        [false, undefined],
      ]);
      expect(materials.map(({ questionUsed, suggested }) => [questionUsed, suggested])).toEqual([
        [false, []],
        [true, ["computer"]],
      ]);
      expect(materials[1]?.history).toEqual([{ say: "家計簿のアプリが欲しい", reply: exchanges?.[0]?.reply }]);
    } finally {
      await app.close();
    }
  });

  it("外国語の断片が混じった返事は1回だけ作り直す。作り直しても残れば、作り直した返事を出す", async () => {
    const { port, materials } = scriptedStaff(
      (material) => ({
        reply: material.fix && material.say.includes("直る") ? "嵐の夜、灯台が光りました。" : "嵐の夜、stampa灯台が光った。",
      }),
      createFakePorts().text.house,
    );
    const { app, talk, gateway, consultOf, drain } = await runtime({ staff: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "灯台の話を作りたい。直るはず");
      await drain();
      expect((await consultOf(alice, consult(1)))?.exchanges[0]).toMatchObject({ reply: "嵐の夜、灯台が光りました。" });
      expect(materials).toHaveLength(2);
      expect(materials[1]?.fix).toBe(foreignFix);
      expect(await gateway.get(alice, retalkKey(consult(1), turn(1)))).toMatchObject({ result: { ok: true } });

      await talk(alice, cmd(2), consult(1), turn(2), "もう一度");
      await drain();
      expect((await consultOf(alice, consult(1)))?.exchanges[1]).toMatchObject({
        reply: "嵐の夜、stampa灯台が光った。",
      });
      expect(materials).toHaveLength(4);
    } finally {
      await app.close();
    }
  });

  it("返事が読めない、提供元が断ったときは、発言の文を消して失敗を伝える。そのあとも話せる", async () => {
    const { port } = scriptedStaff((_material, call) => {
      if (call === 1) return "いいですね。";
      if (call === 2) throw new ProviderRejected(false);
      return { reply: "はい、続けましょう。" };
    }, createFakePorts().text.house);
    const { app, talk, consultOf, drain } = await runtime({ staff: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "一つめ");
      await drain();
      await talk(alice, cmd(2), consult(1), turn(2), "二つめ");
      await drain();
      expect(await consultOf(alice, consult(1))).toMatchObject({ state: "open", notice: "failed", exchanges: [] });
      expect(await turnRows(alice)).toEqual([
        { state: "failed", say: "" },
        { state: "failed", say: "" },
      ]);
      expect(await journal(alice)).not.toContain("一つめ");
      // 同じ番号の再送は、何も足さない（文を消したので、内容は比べない）。
      expect(await talk(alice, cmd(3), consult(1), turn(2), "二つめ")).toMatchObject({ ok: true });
      expect(await turnRows(alice)).toHaveLength(2);
      // 失敗のあとは、また話せる。
      expect(await talk(alice, cmd(4), consult(1), turn(3), "三つめ")).toMatchObject({ ok: true });
      expect((await consultOf(alice, consult(1)))?.notice).toBeUndefined();
      await drain();
      expect((await consultOf(alice, consult(1)))?.exchanges).toMatchObject([
        { say: "三つめ", reply: "はい、続けましょう。" },
      ]);
    } finally {
      await app.close();
    }
  });

  it("T-095 より前に止めた相談も読める。危機で止めた相談は閉じたまま、審査で止めた相談は続けて話せる", async () => {
    const { app, talk, accept, consultOf } = await runtime();
    try {
      const at = now().toISOString();
      await db.query(
        `insert into harbour_consults (user_id, id, company_id, state, notice, crises, started_at, updated_at)
         values ($1, $2, 'studio', 'crisis', null, 1, $4, $4), ($1, $3, 'studio', 'open', 'blocked', 0, $4, $4)`,
        [alice, consult(1), consult(2), at],
      );
      await db.query(
        `insert into harbour_consult_turns (user_id, consult_id, id, seq, state, say, reply, said_at, replied_at)
         values ($1, $2, $4, 1, 'answered', '港の案内を作りたい', 'いいですね。', $7, $7),
           ($1, $2, $5, 2, 'crisis', '', '', $7, null), ($1, $3, $6, 1, 'blocked', '', '', $7, null)`,
        [alice, consult(1), consult(2), turn(1), turn(2), turn(3), at],
      );

      expect(await consultOf(alice, consult(1))).toMatchObject({
        state: "crisis",
        exchanges: [{ id: turn(1), say: "港の案内を作りたい", reply: "いいですね。" }],
      });
      const closed = { ok: false, code: "locked", message: "この相談は閉じています。新しい相談を始めてください。" };
      expect(await talk(alice, cmd(1), consult(1), turn(4), "続き")).toMatchObject(closed);
      expect(await accept(alice, cmd(2), consult(1), work(1))).toMatchObject(closed);

      expect(await consultOf(alice, consult(2))).toMatchObject({ state: "open", notice: "blocked", exchanges: [] });
      // 止めた発言の再送は、何も足さない。新しい発言は受ける。
      expect(await talk(alice, cmd(3), consult(2), turn(3), "前に止めた発言")).toMatchObject({ ok: true });
      expect(await talk(alice, cmd(4), consult(2), turn(5), "新しい話")).toMatchObject({ ok: true });
      expect(await consultOf(alice, consult(2))).toMatchObject({ state: "waiting", exchanges: [] });
    } finally {
      await app.close();
    }
  });

  it("以前は止めていた相談と依頼も、検査せずに社員へ渡し、作品まで作る（T-095）", async () => {
    const { app, talk, accept, post, view, consultOf, drain } = await runtime();
    try {
      const family = "小学生の娘の誕生日に贈れるものを作りたい";
      await talk(alice, cmd(1), consult(1), turn(1), family);
      await drain();
      expect((await consultOf(alice, consult(1)))?.exchanges[0]?.say).toBe(family);

      // 模擬の社員は、最初の発言を企画の題に写す。企画は作り直さずに出す。
      await talk(alice, cmd(2), consult(1), turn(2), "おまかせ");
      await drain();
      expect((await consultOf(alice, consult(1)))?.exchanges[1]?.plan).toMatchObject({ title: family });
      expect(await accept(alice, cmd(3), consult(1), work(1))).toMatchObject({ ok: true });

      // 依頼文で直接頼んでも、止めない。
      await post(alice, cmd(4), {
        type: "harbour.commission",
        workId: work(2),
        companyId: "studio",
        kind: "text",
        brief: "高校二年の主人公が部活で優勝するまでのマンガの筋書き",
      });
      await drain();
      const works = (await view(alice)).harbour?.works ?? [];
      expect(Object.fromEntries(works.map(({ id, state }) => [id, state]))).toEqual({
        [work(1)]: "drafted",
        [work(2)]: "drafted",
      });
      // 生成の仕事は文章だけ。検査の仕事は作らない。
      expect(await db.query("select distinct kind from generation_jobs where user_id = $1", [alice])).toEqual([
        { kind: "text" },
      ]);
    } finally {
      await app.close();
    }
  });

  it("やりとりは10回まで。10回目の材料は最後と伝え、11回目は断る", async () => {
    const { port, materials } = scriptedStaff({ reply: "なるほど。" }, createFakePorts().text.house);
    const { app, talk, accept, drain } = await runtime({ staff: port });
    try {
      for (let index = 1; index <= 10; index++) {
        expect(await talk(alice, cmd(index), consult(1), turn(index), `${index}回目`)).toMatchObject({ ok: true });
        await drain();
      }
      expect(materials.map(({ last }) => last)).toEqual([...Array<boolean>(9).fill(false), true]);
      expect(await talk(alice, cmd(11), consult(1), turn(11), "11回目")).toMatchObject({
        ok: false,
        code: "locked",
        message: "相談はここまでです。企画で作品を頼むか、新しい相談を始めてください。",
      });
      expect(await accept(alice, cmd(12), consult(1), work(1))).toMatchObject({
        ok: false,
        code: "locked",
        message: "まだ企画がありません。",
      });
    } finally {
      await app.close();
    }
  });
});
