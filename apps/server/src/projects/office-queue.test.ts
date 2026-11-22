import { UserId, WorldView } from "@aurora/contracts";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { buildApp } from "../app.ts";
import { DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { appendEvent } from "../events/store.ts";
import { hireStaff, loadHiringTerms } from "../homes/hiring.ts";
import { readHomes } from "../homes/records.ts";
import { createLedger } from "../ledger/index.ts";
import { projectCommands } from "./commands.ts";
import { loadProjectRecipes } from "./recipe-data.ts";

it("空いている別の担当だけが新しい仕事を引き受け、予約を正しく分ける", async () => {
  const db = await createPgliteDb();
  const config = loadConfig({ NODE_ENV: "test" });
  const terms = await loadHiringTerms();
  const recipes = (await loadProjectRecipes()).filter(({ id }) => ["quiz", "minigame"].includes(id));
  const ledger = createLedger({
    db,
    async appendWalletChanged(tx, user, event) {
      await appendEvent(tx, user, new Date().toISOString(), event);
    },
  });
  const app = await buildApp({
    db,
    config,
    game: {
      commands: {
        ...projectCommands({ ledger, recipes, prices: { quiz: { standard: 3000 }, minigame: { standard: 3000 } } }),
        "shop.hire": hireStaff(terms, ledger),
      },
      async projection(tx, user) {
        const view = await readHomes(tx, user);
        return {
          homes: view.homes.map((home) => ({
            ...home,
            primitives: ["text", "code"],
            recipes: recipes.map(({ id }) => id),
          })),
        };
      },
    },
  });
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    const user = UserId.parse(randomUUID());
    await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,$2,'試験',now())", [
      user,
      user,
    ]);
    await db.query(
      "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
      [user, config.consent.version, config.consent.countries],
    );
    const headers = { [DEV_USER_HEADER]: user };
    const command = async (command: object, commandId = randomUUID()) =>
      (await app.inject({ url: "/api/command", method: "POST", headers, payload: { command, commandId } })).json();
    const view = async () => WorldView.parse((await app.inject({ url: "/api/view", headers })).json());
    const build = {
      name: "H14",
      look: { kind: "catalogue", id: "h14" },
      personality: { kind: "catalogue", id: "orderly" },
      voiceId: "unrecorded",
    };
    expect(await command({ type: "home.create", front: "ceo", build })).toMatchObject({ ok: true });
    const [office] = (await view()).homes;
    await ledger.changeCoins(user, "coins", { kind: "milestone", coins: terms.priceCoins, ref: "coins" });
    await ledger.changeEnergy(user, "energy", { kind: "grant_gift", milliEnergy: 12000, ref: "energy" });
    const hire = await command({
      type: "shop.hire",
      homeId: office!.id,
      build: { ...build, look: { kind: "catalogue", id: terms.candidates[0]!.lookId } },
    });
    expect(hire).toMatchObject({ ok: true });
    const request = {
      type: "project.start",
      homeId: office!.id,
      recipeId: "quiz",
      brief: "休日",
      agentIds: [hire.data.agentId],
    };
    const key = randomUUID();
    const first = await command(request, key);
    expect(first.ok).toBe(true);
    expect(await command(request, key)).toEqual(first);
    expect(await command(request)).toMatchObject({ ok: false, code: "locked" });
    expect((await view()).wallet.milliEnergy).toBe(9000);
    const second = await command({ ...request, recipeId: "minigame", agentIds: [office!.leadAgentId] });
    expect(second.ok).toBe(true);
    const accepted = await view();
    expect(accepted.wallet.milliEnergy).toBe(6000);
    expect(accepted.homes[0]?.projects).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.data.projectId, agentIds: [hire.data.agentId], state: "running" }),
        expect.objectContaining({ id: second.data.projectId, agentIds: [office!.leadAgentId], state: "running" }),
      ]),
    );
    expect(await command({ type: "home.change_secretary", homeId: office!.id, lookId: "g12" })).toMatchObject({
      ok: true,
    });
    expect(await command({ ...request, agentIds: [office!.leadAgentId] })).toMatchObject({
      ok: false,
      code: "not_found",
    });
    expect((await view()).wallet.milliEnergy).toBe(6000);
  } finally {
    await app.close();
    await db.close();
  }
});
