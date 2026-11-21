import { HomeId } from "@aurora/contracts";
import { join } from "node:path";
import { z } from "zod";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEFAULT_DEV_USER_ID } from "../auth/fake.ts";
import type { Config } from "../config.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { readHomes } from "../homes/records.ts";
import { createLedger } from "../ledger/index.ts";
import { registerMarketHistory } from "../market/history.ts";
import { createMarket, loadMarket } from "../market/reactions.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createDiskStorage } from "../providers/storage.ts";
import { createProjects } from "./index.ts";
import { registerStoryShelf } from "./shelf.ts";
import { loadProjectRecipes } from "./recipe-data.ts";

export async function buildLocalStory(config: Config, db: Db, root: string) {
  const userId = DEFAULT_DEV_USER_ID;
  const at = new Date().toISOString();
  await db.query(
    "insert into users (id,google_sub,display_name,created_at) values ($1,'local-preview','試用利用者',$2) on conflict (id) do nothing",
    [userId, at],
  );
  await db.query(
    "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,$4) on conflict do nothing",
    [userId, config.consent.version, config.consent.countries, at],
  );
  const ledger = createLedger({
    db,
    now: () => new Date(),
    async appendWalletChanged(tx, id, event) {
      await appendEvent(tx, id, new Date().toISOString(), event);
    },
  });
  if (!(await db.query("select 1 from energy_ledger where user_id = $1", [userId])).length) {
    await ledger.changeEnergy(userId, "local-preview-welcome", {
      kind: "grant_gift",
      ref: "local-preview-welcome",
      milliEnergy: 20_000,
    });
  }
  const story = (await loadProjectRecipes()).find(({ id }) => id === "story");
  if (!story) throw Error("ショートストーリーの品目がありません。");
  const ports = createFakePorts({ delayMs: 250 });
  ports.storage = createDiskStorage(join(root, "media"));
  const market = createMarket(db, ledger, await loadMarket());
  const projects = createProjects({
    db,
    ledger,
    ports,
    recipes: [story],
    onRelease: market.schedule,
    isFirstSession: ({ view }) => !view.homes.some(({ works }) => works.length > 0),
    prices: { story: { standard: 2000 } },
    models: { text: "local-preview", image: "local-preview" },
    quote: () => ({
      userCapMicroUsd: 1000,
      globalCapMicroUsd: 1000,
      estimateMicroUsd: 0,
      reserveMilliEnergy: 0,
      milliYenPerUsd: 150_000,
      markupPermille: 1000,
    }),
  });
  const fake = createFakeAuth(config.env);
  const app = await buildApp({
    config,
    db,
    auth: {
      ...fake,
      async register(app) {
        app.get("/api/auth/entry", async (request) => ({
          step: (await fake.authenticate(request))?.userId === userId ? "ready" : "login",
          available: false,
        }));
        app.post("/api/auth/logout", async (_request, reply) => reply.code(204).send());
      },
    },
    game: {
      commands: projects.commands,
      async projection(tx, id) {
        const view = await readHomes(tx, id);
        return {
          activeHomeId: view.activeHomeId ? HomeId.parse(view.activeHomeId) : undefined,
          homes: view.homes.map((home) => ({
            ...home,
            primitives: ["text"],
            recipes: [story.id],
          })),
        };
      },
    },
  });
  registerMarketHistory(app);
  registerStoryShelf(app);
  app.get("/media/:key", { preHandler: app.requireUser }, async (request, reply) => {
    const key = z.object({ key: z.uuid() }).safeParse(request.params);
    if (!key.success) return reply.code(404).send();
    const [row] = await db.query<{ mime: string }>(
      "select result -> 'artifact' ->> 'mime' as mime from generation_jobs where artifact_key = $1 and user_id = $2 and status = 'done'",
      [key.data.key, request.user?.userId],
    );
    const bytes = row?.mime === "text/plain" && (await ports.storage.get(key.data.key));
    if (!bytes) return reply.code(404).send();
    return reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .type("text/plain; charset=utf-8")
      .send(Buffer.from(bytes));
  });

  let pending: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (pending) return;
    pending = projects
      .workOne()
      .then(async () => {
        await market.workOne();
      })
      .catch((err: unknown) => app.log.error({ err }, "制作処理に失敗しました"))
      .finally(() => {
        pending = undefined;
      });
  }, 150);
  app.addHook("onClose", async () => {
    clearInterval(timer);
    await pending;
  });
  return app;
}
