import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { CommandResult, WorldView } from "@aurora/contracts";
import { expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { loadProjectRecipes } from "../projects/recipe-data.ts";

it("本人の拠点だけを作り、交代しても同じ人物と作品を保つ", async () => {
  const config = loadConfig({ NODE_ENV: "test" });
  const db = await createPgliteDb();
  const app = await buildApp({ config, db });
  const a = randomUUID();
  const b = randomUUID();
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    for (const id of [a, b]) {
      await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,$2,'試験',now())", [id, id]);
      await db.query(
        "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
        [id, config.consent.version, config.consent.countries],
      );
    }
    const post = async (user: string, command: object, commandId = randomUUID()) => {
      const response = await app.inject({
        method: "POST",
        url: "/api/command",
        headers: { [DEV_USER_HEADER]: user },
        payload: { command, commandId },
      });
      return CommandResult.parse(response.json());
    };
    const view = async (user: string) =>
      WorldView.parse(
        (
          await app.inject({
            method: "GET",
            url: "/api/view",
            headers: { [DEV_USER_HEADER]: user },
          })
        ).json(),
      );
    const build = {
      name: "H14",
      look: { kind: "catalogue", id: "h14" },
      personality: { kind: "catalogue", id: "orderly" },
      voiceId: "demo",
    };
    const create = { type: "home.create", front: "ceo", build };
    const retryId = randomUUID();
    const initial = await post(a, create, retryId);
    expect(initial.ok).toBe(true);
    expect(await post(a, create, retryId)).toEqual(initial);
    expect(await post(a, create)).toMatchObject({ ok: false, code: "locked" });
    expect((await view(a)).lastSeq).toBe(1);
    const [office] = (await view(a)).homes;
    expect(office).toBeDefined();
    const createdRoom = await post(a, {
      type: "home.create",
      front: "oshi",
      build: { ...build, personality: { kind: "catalogue", id: "gentle" } },
    });
    expect(createdRoom.ok).toBe(true);
    const both = await view(a);
    const room = both.homes.find(({ front }) => front === "oshi");
    expect(both.homes).toHaveLength(2);
    expect(both.activeHomeId).toBe(room?.id);
    const change = { type: "home.change_secretary", homeId: office!.id, lookId: "g12" };
    expect(await post(b, change)).toMatchObject({ ok: false, code: "not_found" });
    expect(await post(b, { type: "home.activate", homeId: office!.id })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect(await post(a, { ...change, homeId: room!.id })).toMatchObject({ ok: false, code: "not_found" });
    expect(await post(a, { ...change, lookId: "absent" })).toMatchObject({ ok: false, code: "invalid" });
    expect((await view(b)).homes).toHaveLength(0);

    const workId = randomUUID();
    const projectId = randomUUID();
    const [recipe] = await loadProjectRecipes();
    const work = {
      id: workId,
      homeId: office!.id,
      recipeId: recipe!.id,
      title: "作品",
      viewer: "reader",
      parts: [],
      agentIds: [office!.leadAgentId],
      state: "private",
      completedAt: new Date().toISOString(),
      residents: { views: 0, likes: 0, buys: 0 },
      humans: { views: 0, likes: 0, buys: 0 },
      coins: 0,
    };

    await db.query(
      `insert into projects (id,user_id,home_id,recipe,quality,title,brief,agent_ids,started_at,first_session,reserved_id,
        price_milli_energy,state,work_id) values ($1,$2,$3,$4,'standard','作品','',$5,now(),true,$6,10,'completed',$7)`,
      [projectId, a, office!.id, JSON.stringify(recipe), JSON.stringify(work.agentIds), randomUUID(), workId],
    );
    await db.query("insert into works (project_id,id,user_id,home_id,view) values ($1,$2,$3,$4,$5)", [
      projectId,
      workId,
      a,
      office!.id,
      JSON.stringify(work),
    ]);
    expect((await post(a, change)).ok).toBe(true);
    const reassigned = (await view(a)).homes.find(({ id }) => id === office!.id)!;
    const second = reassigned.agents.find(({ id }) => id === reassigned.leadAgentId);
    expect(second?.look.id).toBe("g12");
    expect(reassigned.agents).toHaveLength(2);
    expect(reassigned.works[0]).toMatchObject({ id: workId, agentIds: work.agentIds });
    expect(reassigned.projects[0]).toMatchObject({ id: projectId, agentIds: work.agentIds });
    expect(reassigned.agents.some(({ id }) => id === office?.leadAgentId)).toBe(true);
    expect((await post(a, { ...change, lookId: "h14" })).ok).toBe(true);
    expect((await post(a, { type: "home.activate", homeId: office!.id })).ok).toBe(true);
    const restored = await view(a);
    expect(restored.activeHomeId).toBe(office!.id);
    expect(restored.homes.find(({ id }) => id === office!.id)?.leadAgentId).toBe(work.agentIds[0]);
    expect(restored.homes.find(({ id }) => id === office!.id)?.agents).toHaveLength(2);
  } finally {
    await app.close();
    await db.close();
  }
}, 15000);
