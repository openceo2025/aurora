import { WorkView } from "@aurora/contracts";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { registerTown } from "./town.ts";

it("公開作品への無料の拍手を一度だけ保存し、日本時間の上限を守る", async () => {
  const db = await createPgliteDb();
  const config = loadConfig({ NODE_ENV: "test", PUBLIC_ORIGIN: "https://aurora.example" });
  let now = "2026-11-23T14:59:59.000Z";
  const app = await buildApp({ db, config, now: () => new Date(now) });
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    await registerTown(app, createFakePorts().storage, config);
    const author = randomUUID();
    const visitor = randomUUID();
    for (const user of [author, visitor]) {
      await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,$2,'試験',$3)", [
        user,
        user,
        now,
      ]);
    }
    const accept = (user: string) =>
      db.query(
        "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,$4)",
        [user, config.consent.version, config.consent.countries, now],
      );
    await accept(author);
    const homeId = randomUUID();
    async function work(state: "released" | "private", recipeId: "story" | "quiz" = "story") {
      const projectId = randomUUID();
      const id = randomUUID();
      const quiz = recipeId === "quiz";
      const view = WorkView.parse({
        id,
        homeId,
        recipeId,
        title: "作品 " + id,
        viewer: quiz ? "page" : "reader",
        parts: [
          {
            id: randomUUID(),
            kind: quiz ? "html" : "text",
            mime: quiz ? "text/html" : "text/plain",
            url: "/media/test",
          },
        ],
        agentIds: [],
        state,
        completedAt: now,
        releasedAt: state === "released" ? now : undefined,
        venue: state === "released" ? (quiz ? "arcade" : "bookstore") : undefined,
        residents: { views: 2, likes: 3, buys: 0 },
        humans: { views: 0, likes: 0, buys: 0 },
        coins: 0,
      });
      await db.query(
        `insert into projects (id,user_id,home_id,recipe,quality,title,brief,agent_ids,started_at,
        first_session,reserved_id,price_milli_energy,state,work_id)
        values ($1,$2,$3,'{}','standard','題','依頼','[]',$4,false,$5,0,'completed',$6)`,
        [projectId, author, homeId, now, randomUUID(), id],
      );
      await db.query("insert into works (project_id,id,user_id,home_id,view) values ($1,$2,$3,$4,$5)", [
        projectId,
        id,
        author,
        homeId,
        JSON.stringify(view),
      ]);
      return id;
    }
    const send = (id: string, user = visitor, origin = config.publicOrigin) =>
      app.inject({
        url: "/api/town/works/" + id + "/applause",
        method: "POST",
        headers: { [DEV_USER_HEADER]: user, origin },
      });
    const list = (user = visitor) => app.inject({ url: "/api/town/works", headers: { [DEV_USER_HEADER]: user } });
    const first = await work("released");
    const privateWork = await work("private", "quiz");
    expect((await send(first)).statusCode).toBe(403);
    await accept(visitor);
    expect((await send(first, visitor, "https://other.example")).statusCode).toBe(403);
    expect((await send(first, author)).statusCode).toBe(409);
    expect((await send(privateWork)).statusCode).toBe(404);
    expect((await list()).json().works).toEqual([expect.objectContaining({ id: first, applauded: false })]);
    const replies = await Promise.all([send(first), send(first)]);
    for (const reply of replies) expect(reply.json()).toEqual({ applauded: true, likes: 1 });
    expect((await list()).json().works).toEqual([
      expect.objectContaining({
        id: first,
        applauded: true,
        humans: { views: 0, likes: 1, buys: 0 },
        residents: { views: 2, likes: 3, buys: 0 },
      }),
    ]);
    expect((await list(author)).json().works[0]).toMatchObject({ mine: true, applauded: false });
    expect(await db.query("select envelope -> 'event' as event from events where user_id = $1", [author])).toEqual([
      {
        event: { type: "market.reaction", workId: first, from: "human", name: "街の利用者", kind: "like" },
      },
    ]);
    expect(await db.query("select envelope from events where user_id = $1", [visitor])).toEqual([]);
    await db.query("update works set view=jsonb_set(view,'{state}','\"private\"') where id=$1", [first]);
    expect((await send(first)).statusCode).toBe(404);
    await db.query("update works set view=jsonb_set(view,'{state}','\"released\"') where id=$1", [first]);
    expect((await send(first)).json()).toEqual({ applauded: true, likes: 1 });
    for (let index = 0; index < 9; index++) {
      expect((await send(await work("released", "quiz"))).statusCode).toBe(200);
    }
    const next = await work("released", "quiz");
    expect((await send(next)).statusCode).toBe(429);
    expect((await send(first)).statusCode).toBe(200);
    now = "2026-11-23T15:00:00.000Z";
    expect((await send(next)).statusCode).toBe(200);
    expect(await db.query("select 1 from coin_ledger")).toEqual([]);
    expect(await db.query("select 1 from energy_ledger")).toEqual([]);
  } finally {
    await app.close();
    await db.close();
  }
});
