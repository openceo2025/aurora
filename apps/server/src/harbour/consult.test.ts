import { fileURLToPath } from "node:url";
import {
  HarbourConsultId,
  HarbourTurnId,
  HarbourWorkId,
  UserId,
  WorldView,
  type ModerationRequest,
  type Ports,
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
import { createModerationPort } from "../providers/moderation.ts";
import { harbourConsultMarker, type ConsultMaterial } from "./consult-prompt.ts";
import { retalkKey, talkKey } from "./consult.ts";
import { createHarbour, loadCrisisText, localHarbourStaff, localHarbourWriter } from "./index.ts";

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
const crisisText = "（危機の定型文）";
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

/** 審査。見た依頼を記録し、決まった言葉で止める。 */
function watchedModeration(decide: (input: ModerationRequest) => "allowed" | "blocked" | "crisis" = () => "allowed") {
  const seen: ModerationRequest[] = [];
  const port: Ports["moderation"] = {
    async check(input) {
      seen.push(input);
      const verdict = decide(input);
      if (verdict === "crisis") return { allowed: false, reasons: ["self_harm"], crisis: true, usage };
      return verdict === "blocked"
        ? { allowed: false, reasons: ["other"], crisis: false, usage }
        : { allowed: true, reasons: [], crisis: false, usage };
    },
  };
  return { port, seen };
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

  async function runtime({ staff, moderation }: { staff?: TextPort; moderation?: Ports["moderation"] } = {}) {
    const ports = createFakePorts({ costMicroUsd: 3 });
    const writer = localHarbourWriter(ports.text.house);
    ports.text.house = staff ?? localHarbourStaff(writer);
    if (moderation) ports.moderation = moderation;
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
      crisisText,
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
      // 返事を待つ間は、発言の文を写しに入れない（審査の前）。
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

  it("企画に未成年が書かれていたら1回だけ作り直す。直らなければ企画だけ外す", async () => {
    const childPlan = { title: "八歳の誕生日に", brief: "小学生の娘が主人公の話" };
    const cleanPlan = { title: "灯台のカモメ", brief: "灯台に住む大人のカモメが、誕生日の朝に歌う短いお話" };
    const { port, materials } = scriptedStaff(
      (material) => ({
        reply: "娘さんのお誕生日、すてきですね。",
        plan: material.fix && material.say.includes("直る") ? cleanPlan : childPlan,
      }),
      createFakePorts().text.house,
    );
    const { app, talk, gateway, consultOf, drain } = await runtime({ staff: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "小学生の娘の誕生日に贈りたい。直るはず");
      await drain();
      expect((await consultOf(alice, consult(1)))?.exchanges[0]).toMatchObject({ plan: cleanPlan });
      expect(materials).toHaveLength(2);
      expect(materials[1]?.fix).toContain("子どもを登場させない企画に直してください");
      expect(await gateway.get(alice, retalkKey(consult(1), turn(1)))).toMatchObject({ result: { ok: true } });

      await talk(alice, cmd(2), consult(1), turn(2), "やっぱり娘を主人公に");
      await drain();
      const second = (await consultOf(alice, consult(1)))?.exchanges[1];
      expect(second).toMatchObject({ reply: "娘さんのお誕生日、すてきですね。" });
      expect(second?.plan).toBeUndefined();
      expect(materials).toHaveLength(4);
    } finally {
      await app.close();
    }
  });

  it("作り直しても「稼げる」が残る返事は出さず、発言の文を消して失敗を伝える", async () => {
    const { port, materials } = scriptedStaff({ reply: "このアプリなら稼げます。" }, createFakePorts().text.house);
    const { app, talk, consultOf, drain } = await runtime({ staff: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "副業のアイデアがほしい");
      await drain();
      expect(materials[1]?.fix).toContain("お金の約束にふれずに");
      expect(await consultOf(alice, consult(1))).toMatchObject({ state: "open", notice: "failed", exchanges: [] });
      expect(await turnRows(alice)).toEqual([{ state: "failed", say: "" }]);
      expect(await journal(alice)).not.toContain("稼げ");
      expect(await journal(alice)).not.toContain("副業のアイデア");
      // 失敗のあとは、また話せる。
      expect(await talk(alice, cmd(2), consult(1), turn(2), "別の話")).toMatchObject({ ok: true });
      expect((await consultOf(alice, consult(1)))?.notice).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("返事が読めない、提供元が断ったときは、発言の文を消して失敗を伝える", async () => {
    const { port } = scriptedStaff((_material, call) => {
      if (call === 1) return "いいですね。";
      throw new ProviderRejected(false);
    }, createFakePorts().text.house);
    const { app, talk, consultOf, drain } = await runtime({ staff: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "一つめ");
      await drain();
      await talk(alice, cmd(2), consult(1), turn(2), "二つめ");
      await drain();
      expect(await consultOf(alice, consult(1))).toMatchObject({ notice: "failed", exchanges: [] });
      expect(await turnRows(alice)).toEqual([
        { state: "failed", say: "" },
        { state: "failed", say: "" },
      ]);
    } finally {
      await app.close();
    }
  });

  it("審査で止めた発言は、文を消して止めた事実だけを残す。写しと出来事に文が入らない", async () => {
    const { port, seen } = watchedModeration((input) => (input.text?.includes("止める言葉") ? "blocked" : "allowed"));
    const { app, talk, consultOf, drain } = await runtime({ moderation: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "止める言葉を含む相談");
      await drain();
      expect(await consultOf(alice, consult(1))).toMatchObject({ state: "open", notice: "blocked", exchanges: [] });
      expect(await turnRows(alice)).toEqual([{ state: "blocked", say: "" }]);
      expect(await journal(alice)).not.toContain("止める言葉");
      expect(seen.every(({ conversation }) => conversation === true)).toBe(true);
      // 同じ番号の再送は、何も足さない（止めた発言は文がないので、内容は比べない）。
      expect(await talk(alice, cmd(2), consult(1), turn(1), "止める言葉を含む相談")).toMatchObject({ ok: true });
      expect(await turnRows(alice)).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("危機の発言には定型文を出して相談を止め、文は残さず回数だけ数える", async () => {
    const { port } = watchedModeration((input) => (input.text?.includes("消えてしまいたい") ? "crisis" : "allowed"));
    const { app, talk, accept, consultOf, drain } = await runtime({ moderation: port });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "港の案内を作りたい");
      await drain();
      await talk(alice, cmd(2), consult(1), turn(2), "もう消えてしまいたい");
      await drain();
      const stopped = await consultOf(alice, consult(1));
      expect(stopped).toMatchObject({ state: "crisis", crisisText });
      expect(stopped?.exchanges.map(({ say }) => say)).toEqual(["港の案内を作りたい"]);
      expect(await turnRows(alice)).toEqual([
        { state: "answered", say: "港の案内を作りたい" },
        { state: "crisis", say: "" },
      ]);
      expect(await db.query("select crises from harbour_consults where user_id = $1", [alice])).toEqual([
        { crises: 1 },
      ]);
      expect(await journal(alice)).not.toContain("消えてしまいたい");
      // その相談では、作品づくりの話を止める。
      expect(await talk(alice, cmd(3), consult(1), turn(3), "続き")).toMatchObject({
        ok: false,
        code: "locked",
        message: "この相談では、作品づくりの話を止めています。",
      });
      expect(await accept(alice, cmd(4), consult(1), work(1))).toMatchObject({ ok: false, code: "locked" });
    } finally {
      await app.close();
    }
  });

  it("家族の話は会話の検査で通り、企画の作品は作品の検査で調べる（2026-12-08のオーナー決定）", async () => {
    // 審査の部品は本物。AI の判定はいつも許可にして、決まった規則（未成年の言葉）の働きを見る。
    const allowAll: TextPort = {
      async *stream() {
        yield { type: "done", text: '{"allowed":true,"reasons":[],"crisis":false}', usage };
      },
    };
    const moderation = createModerationPort(allowAll, "checker");
    const seen: ModerationRequest[] = [];
    const watched: Ports["moderation"] = {
      check: (input, context) => {
        seen.push(input);
        return moderation.check(input, context);
      },
    };
    const { app, talk, accept, post, view, consultOf, drain } = await runtime({ moderation: watched });
    try {
      await talk(alice, cmd(1), consult(1), turn(1), "小学生の娘の誕生日に、何か贈れるものを作りたい");
      await drain();
      expect((await consultOf(alice, consult(1)))?.exchanges[0]?.say).toBe(
        "小学生の娘の誕生日に、何か贈れるものを作りたい",
      );
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.every(({ conversation }) => conversation === true)).toBe(true);

      // 模擬の社員は最初の発言を企画に写すので、企画に「小学生」が入る。作り直しても残るので、企画は出さない。
      await talk(alice, cmd(2), consult(1), turn(2), "おまかせ");
      await drain();
      const second = (await consultOf(alice, consult(1)))?.exchanges[1];
      expect(second?.say).toBe("おまかせ");
      expect(second?.plan).toBeUndefined();
      expect(await accept(alice, cmd(3), consult(1), work(1))).toMatchObject({
        ok: false,
        code: "locked",
        message: "まだ企画がありません。",
      });

      // 依頼文で直接頼めば、作品の検査が今までどおり止める。
      seen.length = 0;
      await post(alice, cmd(4), {
        type: "harbour.commission",
        workId: work(2),
        companyId: "studio",
        kind: "text",
        brief: "小学生の娘が主人公の話",
      });
      await drain();
      expect((await view(alice)).harbour?.works).toMatchObject([{ id: work(2), state: "failed" }]);
      expect(seen.length).toBeGreaterThan(0);
      expect(seen.some(({ conversation }) => conversation === true)).toBe(false);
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

  it("危機の定型文は content/safety/crisis.md から読む", async () => {
    const text = await loadCrisisText();
    expect(text).toMatch(/^ここからは、役を離れて、AIとしてお伝えします。/u);
    expect(text).toContain("0120-061-338");
  });
});
