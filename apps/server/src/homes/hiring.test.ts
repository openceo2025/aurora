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
import { createLedger } from "../ledger/index.ts";
import { hireStaff, loadHiringTerms } from "./hiring.ts";

it("事務所に制作担当を一度だけ迎え、コインと権限を確かめる", async () => {
  const db = await createPgliteDb();
  const config = loadConfig({ NODE_ENV: "test" });
  const terms = await loadHiringTerms();
  const ledger = createLedger({
    db,
    async appendWalletChanged(tx, user, event) {
      await appendEvent(tx, user, new Date().toISOString(), event);
    },
  });
  const app = await buildApp({ db, config, game: { commands: { "shop.hire": hireStaff(terms, ledger) } } });
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    const user = UserId.parse(randomUUID());
    const other = UserId.parse(randomUUID());
    for (const id of [user, other]) {
      await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,$2,'試験',now())", [id, id]);
    }
    const accept = async (id: UserId) =>
      db.query(
        "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
        [id, config.consent.version, config.consent.countries],
      );
    const command = async (command: object, id = user, commandId = randomUUID()) =>
      (
        await app.inject({
          url: "/api/command",
          method: "POST",
          headers: { [DEV_USER_HEADER]: id },
          payload: { command, commandId },
        })
      ).json();
    const view = async () =>
      WorldView.parse(
        (
          await app.inject({
            url: "/api/view",
            headers: { [DEV_USER_HEADER]: user },
          })
        ).json(),
      );
    await accept(user);
    const build = {
      name: "H14",
      look: { kind: "catalogue", id: "h14" },
      personality: { kind: "catalogue", id: "orderly" },
      voiceId: "unrecorded",
    };
    expect(await command({ type: "home.create", front: "ceo", build })).toMatchObject({ ok: true });
    expect(
      await command({
        type: "home.create",
        front: "oshi",
        build: { ...build, personality: { kind: "catalogue", id: "gentle" } },
      }),
    ).toMatchObject({ ok: true });
    const initial = await view();
    const office = initial.homes.find(({ front }) => front === "ceo")!;
    const story = initial.homes.find(({ front }) => front === "oshi")!;
    expect(terms.candidates).toHaveLength(3);
    const candidate = terms.candidates[0]!;
    const hire = {
      type: "shop.hire",
      homeId: office.id,
      build: {
        ...build,
        name: "改変",
        look: { kind: "catalogue", id: candidate.lookId },
      },
    };
    expect(await command(hire, other)).toMatchObject({ ok: false, code: "not_accepted" });
    await accept(other);
    expect(await command(hire, other)).toMatchObject({ ok: false, code: "not_found" });
    expect(await command({ ...hire, homeId: story.id })).toMatchObject({ ok: false, code: "not_found" });
    expect(await command({ ...hire, build })).toMatchObject({ ok: false, code: "invalid" });
    await ledger.changeCoins(user, "seed", { kind: "milestone", coins: terms.priceCoins - 1, ref: "seed" });
    expect(await command(hire)).toMatchObject({ ok: false, code: "not_enough_coins" });
    expect((await view()).homes.find(({ id }) => id === office.id)?.agents).toHaveLength(1);
    await ledger.changeCoins(user, "last-coin", { kind: "milestone", coins: 1, ref: "last-coin" });

    const key = randomUUID();
    const first = await command(hire, user, key);
    expect(first).toMatchObject({ ok: true, data: { agentId: expect.any(String) } });
    expect(await command(hire, user, key)).toEqual(first);
    expect(await command(hire, user)).toEqual(first);
    const snapshot = await view();
    const next = snapshot.homes.find(({ id }) => id === office.id)!;
    expect(next.leadAgentId).toBe(office.leadAgentId);
    expect(next.agents.filter(({ role }) => role === "staff")).toEqual([
      expect.objectContaining({
        id: first.data.agentId,
        name: candidate.name,
        agencyId: "house",
        role: "staff",
        personality: { kind: "catalogue", id: candidate.personality },
      }),
    ]);
    expect(snapshot.wallet.coins).toBe(0);
    expect(await db.query("select coins from coin_ledger where user_id = $1 and kind = 'spend'", [user])).toHaveLength(
      1,
    );
    expect(
      await db.query(
        "select id from events where user_id = $1 and envelope #>> '{event,type}' = 'home.changed' and seq > $2",
        [user, initial.lastSeq],
      ),
    ).toHaveLength(1);
  } finally {
    await app.close();
    await db.close();
  }
});
