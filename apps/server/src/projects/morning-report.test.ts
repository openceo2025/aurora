import { HomeId, IsoTime, UserId, VenueId, WorkId, WorldView, type FrontId, type WorkView } from "@aurora/contracts";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { appendEvent } from "../events/store.ts";
import { registerHomeScenes } from "./home-scenes.ts";

it("両方の拠点で昨日の実績を分け、読了、順位、日付と所有の境界を守る", async () => {
  const db = await createPgliteDb();
  const config = loadConfig({ NODE_ENV: "test", PUBLIC_ORIGIN: "https://aurora.example" });
  let now = "2026-11-23T14:59:59.000Z";
  const app = await buildApp({ db, config, now: () => new Date(now) });
  const author = UserId.parse(randomUUID());
  const other = UserId.parse(randomUUID());
  const send = (user: UserId, url: string, payload?: object) =>
    app.inject({
      url,
      headers: { origin: config.publicOrigin, [DEV_USER_HEADER]: user },
      ...(payload && { method: "POST", payload }),
    });
  const visit = (id: HomeId, user = author) => send(user, `/api/homes/${id}/scene`);
  const read = (id: HomeId, scene: string, date?: string, user = author) =>
    send(user, `/api/homes/${id}/scene`, { scene, date });
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    await registerHomeScenes(app, config);
    for (const id of [author, other]) {
      await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,$2,'試験',now())", [id, id]);
      await db.query(
        "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
        [id, config.consent.version, config.consent.countries],
      );
    }
    async function home(user: UserId, front: FrontId) {
      const response = await send(user, "/api/command", {
        commandId: randomUUID(),
        command: {
          type: "home.create",
          front,
          build: {
            name: "H14",
            look: { kind: "catalogue", id: "h14" },
            personality: { kind: "catalogue", id: front === "ceo" ? "orderly" : "gentle" },
            voiceId: "demo",
          },
        },
      });
      expect(response.json()).toMatchObject({ ok: true });
      return WorldView.parse((await send(user, "/api/view")).json()).homes.find((entry) => entry.front === front)!;
    }
    const story = await home(author, "oshi");
    const office = await home(author, "ceo");
    const rival = await home(other, "ceo");
    const quiet = await home(other, "oshi");
    const yesterday = IsoTime.parse("2026-11-23T06:00:00.000Z");
    const afterMidnight = IsoTime.parse("2026-11-23T15:00:00.000Z");
    async function exhibit(
      user: UserId,
      homeId: HomeId,
      title: string,
      venue: "bookstore" | "arcade",
      state: WorkView["state"] = "released",
    ) {
      const project = randomUUID();
      const id = WorkId.parse(randomUUID());
      const view = {
        id,
        homeId,
        title,
        state,
        recipeId: venue === "bookstore" ? "story" : "quiz",
        viewer: venue === "bookstore" ? "reader" : "page",
        parts: [],
        agentIds: [],
        completedAt: yesterday,
        releasedAt: state === "released" ? yesterday : undefined,
        venue,
        residents: { views: 40, likes: 30, buys: 20 },
        humans: { views: 0, likes: 15, buys: 0 },
        coins: 999,
        review: {
          scores: { fun: 40, original: 40, finish: 40, clear: 40, moving: 40 },
          good: "工夫された導入",
          hint: "結末に選んだ理由を添える",
          tags: [],
          source: "local",
        },
      };
      await db.query(
        `insert into projects (id,user_id,home_id,recipe,quality,title,brief,agent_ids,started_at,
        first_session,reserved_id,price_milli_energy,state,work_id) values ($1,$2,$3,'{}','standard',$4,'','[]',$5,false,$6,0,'completed',$7)`,
        [project, user, homeId, title, yesterday, randomUUID(), id],
      );
      await db.query("insert into works (project_id,id,user_id,home_id,view) values ($1,$2,$3,$4,$5)", [
        project,
        id,
        user,
        homeId,
        JSON.stringify(view),
      ]);
      if (state === "released")
        await db.transaction((tx) =>
          appendEvent(tx, user, yesterday, { type: "work.released", workId: id, venue: VenueId.parse(venue) }, homeId),
        );
      return id;
    }
    const text = await exhibit(author, story.id, "雨の駅", "bookstore");
    const game = await exhibit(author, office.id, "灯台", "arcade");
    const rivalGame = await exhibit(other, rival.id, "他の作品", "arcade");
    const hidden = await exhibit(author, office.id, "未発表", "arcade", "private");
    const removed = await exhibit(author, office.id, "取り下げ済み", "arcade");
    await db.query('update works set view = view || \'{"state":"private"}\' where id = $1', [removed]);
    await db.transaction(async (tx) => {
      await appendEvent(
        tx,
        author,
        yesterday,
        { type: "market.reaction", workId: text, from: "human", name: "利用者", kind: "like" },
        story.id,
      );
      await appendEvent(
        tx,
        author,
        yesterday,
        { type: "market.reaction", workId: game, from: "resident", name: "AI住民", kind: "buy", coins: 7 },
        office.id,
      );
      await appendEvent(
        tx,
        author,
        yesterday,
        { type: "market.reaction", workId: hidden, from: "resident", name: "AI住民", kind: "buy", coins: 30 },
        office.id,
      );
      await appendEvent(
        tx,
        author,
        yesterday,
        { type: "market.reaction", workId: removed, from: "resident", name: "AI住民", kind: "buy", coins: 30 },
        office.id,
      );
      for (const at of [yesterday, yesterday])
        await appendEvent(
          tx,
          other,
          at,
          {
            type: "market.reaction",
            workId: rivalGame,
            from: "resident",
            name: "AI住民",
            kind: "buy",
            coins: 5,
          },
          rival.id,
        );
      await appendEvent(
        tx,
        author,
        afterMidnight,
        { type: "market.reaction", workId: game, from: "resident", name: "AI住民", kind: "buy", coins: 12 },
        office.id,
      );
    });
    for (const { id, front } of [story, office]) {
      expect((await read(id, "audience")).statusCode).toBe(409);
      expect((await read(id, "intro")).statusCode).toBe(204);
      expect((await visit(id)).json().scene.id).toBe("debut");
      expect((await read(id, "debut")).statusCode).toBe(204);
      const audience = (await visit(id)).json().scene;
      expect(audience).toMatchObject({ id: "audience", title: front === "ceo" ? "はじめての売上" : "はじめての拍手" });
      expect(JSON.stringify(audience)).toContain(
        front === "ceo" ? "この最初の一件で7コイン" : "街の利用者から初めて拍手",
      );
      expect(JSON.stringify(audience)).not.toMatch(/未発表|取り下げ済み|他の作品/);
      expect((await read(id, "audience", undefined, other)).statusCode).toBe(404);
      expect((await read(id, "audience")).statusCode).toBe(204);
      expect((await read(id, "audience")).statusCode).toBe(204);
      expect((await visit(id)).json().scene).toBeNull();
    }
    const quietWork = await exhibit(other, quiet.id, "まだ反応がない物語", "bookstore");
    expect((await read(quiet.id, "intro", undefined, other)).statusCode).toBe(204);
    expect((await read(quiet.id, "debut", undefined, other)).statusCode).toBe(204);
    expect((await visit(quiet.id, other)).json().scene).toBeNull();
    expect((await read(quiet.id, "audience", undefined, other)).statusCode).toBe(409);
    await db.transaction((tx) =>
      appendEvent(
        tx,
        other,
        yesterday,
        { type: "market.reaction", workId: quietWork, from: "resident", name: "AI住民", kind: "like" },
        quiet.id,
      ),
    );
    expect(JSON.stringify((await visit(quiet.id, other)).json().scene)).toContain("AI住民から初めて拍手");
    await db.query('update works set view = view || \'{"state":"private"}\' where id = $1', [quietWork]);
    expect((await visit(quiet.id, other)).json().scene).toBeNull();
    now = afterMidnight;
    const date = "2026-11-24";
    expect((await visit(office.id, other)).statusCode).toBe(404);
    expect((await read(office.id, "morning", date, other)).statusCode).toBe(404);
    expect((await read(office.id, "morning", "2026-11-25")).statusCode).toBe(409);
    const daily = await visit(office.id);
    expect(daily.statusCode, daily.body).toBe(200);
    const report = daily.json().scene;
    expect(report).toMatchObject({ id: "morning", date });
    expect(report.lines.map(({ text }: { text: string }) => text).join(" ")).toContain("ゲームセンターで2位");
    expect(JSON.stringify(report)).toContain("購入1件");
    expect(JSON.stringify(report)).toContain("7コイン");
    expect(JSON.stringify(report)).toContain("結末に選んだ理由を添える");
    expect(JSON.stringify(report)).not.toMatch(/12コイン|999コイン|未発表|取り下げ済み/);
    for (const response of await Promise.all([read(office.id, "morning", date), read(office.id, "morning", date)])) {
      expect(response.statusCode).toBe(204);
    }
    expect((await visit(office.id)).json().scene).toBeNull();
    expect(JSON.stringify((await visit(story.id)).json().scene)).toContain("利用者からの拍手は1件");
    now = "2026-11-24T15:00:00.000Z";
    expect(JSON.stringify((await visit(office.id)).json().scene)).toContain("12コイン");
    expect((await visit(story.id)).json().scene).toBeNull();
  } finally {
    await app.close();
    await db.close();
  }
});
