import { createModerationPort } from "../providers/moderation.ts";
import { fileURLToPath } from "node:url";
import { Recipe, WorldView } from "@aurora/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DEV_USER_HEADER } from "../auth/fake.ts";
import { loadMigrations, runMigrations, type Migration } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { isSelfContainedPage } from "./page.ts";
import { loadProjectRecipes } from "./recipe-data.ts";
import { author, homeId, other, recipePorts, safePage, setupProject } from "./test.fixture.ts";

const start = Date.parse("2026-11-18T05:00:00.000Z");
const id = (index: number) => `11111111-0000-4000-8000-${String(index).padStart(12, "0")}`;

describe("作品づくり", () => {
  let db: Db;
  let migrations: Migration[];
  let time: number;

  beforeAll(async () => {
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
  });
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
    time = start;
  });
  afterAll(async () => {
    await db.close();
  });

  async function run(options?: Parameters<typeof setupProject>[2]) {
    const runtime = await setupProject(db, () => new Date(time), options);
    const post = (commandId: string, command: object, user = author) =>
      runtime.app.inject({
        method: "POST",
        url: "/api/command",
        headers: { [DEV_USER_HEADER]: user },
        payload: { commandId, command },
      });
    const snapshot = async () => {
      const response = await runtime.app.inject({
        method: "GET",
        url: "/api/view",
        headers: { [DEV_USER_HEADER]: author },
      });
      expect(response.statusCode).toBe(200);
      return WorldView.parse(response.json()).homes[0];
    };
    const startRecipe = (recipeId: string, key = id(1)) =>
      post(key, { type: "project.start", homeId, recipeId, brief: "休日" });
    const drain = async () => {
      for (let index = 0; index < 50; index++) {
        if (!(await runtime.projects.workOne())) return;
      }
      throw new Error("作品の処理が止まりませんでした。");
    };
    return { ...runtime, post, snapshot, startRecipe, drain };
  }

  async function events() {
    return (
      await db.query<{ event: { type: string; by?: string; willRetry?: boolean } }>(
        "select envelope -> 'event' as event from events where user_id = $1 order by seq",
        [author],
      )
    ).map(({ event }) => event);
  }

  it("診断は質問を1回だけ聞き、初回20秒の期限でおすすめを選んで完成する", async () => {
    const { startRecipe, drain, snapshot, ledger, app } = await run({ firstSession: true });
    try {
      const reply = await startRecipe("quiz");
      expect(reply.statusCode).toBe(200);
      expect((await startRecipe("quiz")).json()).toEqual(reply.json());
      await drain();
      const question = (await snapshot())?.questions[0];
      expect(question?.expiresAt).toBe(new Date(start + 20_000).toISOString());
      expect((await snapshot())?.projects[0]?.state).toBe("waiting_answer");
      time += 19_999;
      await drain();
      expect((await snapshot())?.works).toEqual([]);
      time += 1;
      await drain();
      const { works, projects, questions } = (await snapshot()) ?? {};
      expect(questions).toEqual([]);
      expect(projects?.[0]?.state).toBe("completed");
      expect(works).toHaveLength(1);
      expect(works?.[0]?.parts[0]).toMatchObject({ kind: "html", mime: "text/html" });
      expect(await ledger.getBalance(author)).toEqual({ coins: 0, milliEnergy: 7000 });
      const journal = await events();
      expect(journal.filter(({ type }) => type === "question.asked")).toHaveLength(1);
      expect(journal.filter(({ type }) => type === "question.resolved")).toMatchObject([{ by: "agent" }]);
      expect(journal.filter(({ type }) => type === "work.completed")).toHaveLength(1);
      expect(journal.filter(({ type }) => type === "step.progress")).toHaveLength(2);
    } finally {
      await app.close();
    }
  });

  it("初回の物語を本文付きで完成させ、書店へ発表する", async () => {
    const { startRecipe, drain, snapshot, post, app, ports } = await run({ firstSession: true });
    try {
      expect((await startRecipe("story")).statusCode).toBe(200);
      await drain();
      const question = (await snapshot())?.questions[0];
      expect(question?.options.map(({ id }) => id)).toEqual(["warm", "surprise"]);
      expect(question?.recommended).toBe("warm");
      expect(
        (await post(id(2), { type: "question.answer", questionId: question?.id, optionId: "surprise" })).statusCode,
      ).toBe(200);
      await drain();
      const work = (await snapshot())?.works[0];
      expect(work).toMatchObject({ recipeId: "story", viewer: "reader", state: "private" });
      expect(work?.parts).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "text" })]));
      const part = work?.parts.find(({ kind }) => kind === "text");
      expect(Buffer.from((await ports.storage.get(part!.id))!).toString("utf8")).toContain("思いがけない");
      expect((await events()).filter(({ type }) => type === "question.asked")).toHaveLength(1);
      expect((await post(id(3), { type: "work.release", workId: work?.id })).statusCode).toBe(200);
      expect((await snapshot())?.works[0]).toMatchObject({ state: "released", venue: "bookstore" });
    } finally {
      await app.close();
    }
  });

  it("公開審査で拒否された本文は拠点に残り、発表できない", async () => {
    const ports = recipePorts();
    ports.moderation = createModerationPort(
      {
        async *stream({ system }) {
          const text = system.includes("公開前の検査")
            ? '{"allowed":false,"reasons":["existing_character"],"crisis":false}'
            : '{"allowed":true,"reasons":[],"crisis":false}';
          yield { type: "done", text, usage: { costMicroUsd: 0 } };
        },
      },
      "checker",
    );
    const { startRecipe, drain, snapshot, post, app, ledger } = await run({ firstSession: true, ports });
    try {
      expect((await startRecipe("story")).statusCode).toBe(200);
      await drain();
      const question = (await snapshot())?.questions[0];
      expect(
        (await post(id(2), { type: "question.answer", questionId: question?.id, optionId: "warm" })).statusCode,
      ).toBe(200);
      await drain();
      const work = (await snapshot())?.works[0];
      expect(work).toMatchObject({ state: "blocked", parts: [expect.objectContaining({ kind: "text" })] });
      expect(work?.venue).toBeUndefined();
      expect(work?.publicUrl).toBeUndefined();
      const part = work?.parts[0];
      if (!part) throw new Error("本文がありません。");
      expect(Buffer.from((await ports.storage.get(part.id)) ?? []).toString("utf8")).toContain("光");
      expect((await post(id(3), { type: "work.release", workId: work?.id })).statusCode).toBeGreaterThanOrEqual(400);
      expect((await events()).some(({ type }) => type === "work.released")).toBe(false);
      expect(await ledger.getBalance(author)).toEqual({ coins: 0, milliEnergy: 8000 });
    } finally {
      await app.close();
    }
  });

  it("イラストを完成させ、本人だけが1回発表できる", async () => {
    const { startRecipe, drain, snapshot, post, app } = await run();
    try {
      expect((await startRecipe("illust")).statusCode).toBe(200);
      await drain();
      const work = (await snapshot())?.works[0];
      expect(work?.cover).toMatchObject({ kind: "image", mime: "image/png" });
      const release = { type: "work.release", workId: work?.id };
      expect((await post(id(2), release, other)).statusCode).toBe(404);
      expect((await post(id(2), release)).statusCode).toBe(200);
      expect((await post(id(3), release)).statusCode).toBe(200);
      expect((await snapshot())?.works[0]).toMatchObject({ state: "released", venue: "gallery" });
      expect((await events()).filter(({ type }) => type === "work.released")).toHaveLength(1);
      const released = (await snapshot())?.works[0];
      await db.query(
        `insert into market_reactions (work_id,resident_id,resident_name,kind,coins,due_at,delivered_at)
         values ($1,'resident','住民','view',0,now(),now()), ($1,'resident','住民','like',0,now(),null)`,
        [work?.id],
      );
      const withdraw = { type: "work.withdraw", workId: work?.id };
      expect((await post(id(4), withdraw, other)).statusCode).toBe(404);
      expect((await post(id(4), withdraw)).statusCode).toBe(200);
      expect((await post(id(4), withdraw)).statusCode).toBe(200);
      expect((await post(id(5), withdraw)).statusCode).toBe(200);
      const after = (await snapshot())?.works[0];
      expect(after).toMatchObject({
        state: "private",
        parts: released?.parts,
        residents: released?.residents,
        coins: released?.coins,
      });
      expect(after?.venue).toBeUndefined();
      expect(after?.releasedAt).toBeUndefined();
      expect(after?.publicUrl).toBeUndefined();
      expect((await events()).filter(({ type }) => type === "work.withdrawn")).toHaveLength(1);
      expect(await db.query("select kind from market_reactions where work_id = $1", [work?.id])).toEqual([
        { kind: "view" },
      ]);
    } finally {
      await app.close();
    }
  });

  it("通常は30分待ち、持ち主の回答で一度だけ進む", async () => {
    const { startRecipe, drain, snapshot, post, app } = await run();
    try {
      await startRecipe("quiz");
      await drain();
      const question = (await snapshot())?.questions[0];
      expect(question?.expiresAt).toBe(new Date(start + 30 * 60_000).toISOString());
      const answer = { type: "question.answer", questionId: question?.id, optionId: "different" };
      expect((await post(id(2), answer, other)).statusCode).toBe(404);
      expect((await post(id(2), answer)).statusCode).toBe(200);
      expect((await post(id(3), answer)).statusCode).toBe(400);
      await drain();
      expect((await snapshot())?.works).toHaveLength(1);
      expect((await events()).filter(({ type }) => type === "question.resolved")).toMatchObject([{ by: "user" }]);
    } finally {
      await app.close();
    }
  });

  it("確かめられた失敗が3回続いたら作品を止めて全額を戻す", async () => {
    let failures = 0;
    const ports = createFakePorts({
      fail: (kind) => {
        if (kind !== "image") return undefined;
        failures++;
        return "reject";
      },
    });
    const { startRecipe, drain, snapshot, ledger, app } = await run({ ports });
    try {
      await startRecipe("illust");
      await drain();
      expect(failures).toBe(3);
      expect((await snapshot())?.projects[0]?.state).toBe("failed");
      expect((await snapshot())?.works).toEqual([]);
      expect(await ledger.getBalance(author)).toEqual({ coins: 0, milliEnergy: 8000 });
      expect((await events()).filter(({ type }) => type === "step.failed").map(({ willRetry }) => willRetry)).toEqual([
        true,
        true,
        false,
      ]);
      expect((await events()).filter(({ type }) => type === "project.failed")).toMatchObject([
        { refundedMilliEnergy: 1000 },
      ]);
    } finally {
      await app.close();
    }
  });

  it("残高不足なら命令の時点で断る", async () => {
    const { startRecipe, snapshot, app } = await run({ prices: { illust: { standard: 9000 } } });
    try {
      const result = await startRecipe("illust");
      expect(result.json()).toMatchObject({ code: "not_enough_energy" });
      expect((await snapshot())?.projects).toEqual([]);
    } finally {
      await app.close();
    }
  });

  it("作品づくりのコードを変えず、短い読み物の品目をデータで追加できる", async () => {
    const story = Recipe.parse({
      id: "test_story",
      name: "短いお話",
      blurb: "",
      cluster: "story",
      requires: ["text"],
      viewer: "reader",
      venue: "bookstore",
      weight: "small",
      estimatedSeconds: 20,
      fronts: ["ceo"],
      steps: [
        { id: "write", kind: "write", label: "お話を書く" },
        { id: "check", kind: "moderate", label: "お話を確かめる" },
      ],
    });
    const { startRecipe, drain, snapshot, app } = await run({
      recipes: [...(await loadProjectRecipes()), story],
      ports: recipePorts(),
    });
    try {
      expect((await startRecipe("omakase")).statusCode).toBe(200);
      await drain();
      expect((await snapshot())?.works[0]).toMatchObject({
        recipeId: "test_story",
        viewer: "reader",
        parts: [{ kind: "text" }],
      });
    } finally {
      await app.close();
    }
  });
});

it("診断ページの内部表示は通し、外部の部品・通信・送信先を落とす", () => {
  expect(isSelfContainedPage(safePage)).toBe(true);
  for (const invalid of [
    '<link rel="stylesheet" href="https://example.test/style.css">',
    '<img src="/remote.png">',
    '<script src="https://example.test/widget.js"></script>',
    '<form action="https://example.test/send"><input name="name"></form>',
    "<style>p{background:url(https://example.test/paper.png)}</style>",
    '<meta http-equiv="refresh" content="0; url=https://example.test">',
  ]) {
    expect(isSelfContainedPage("<!doctype html><html><body>" + invalid + "</body></html>")).toBe(false);
  }
});
