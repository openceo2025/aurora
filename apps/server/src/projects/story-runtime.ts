import { LedgerError } from "@aurora/core";
import type { CommandContext } from "../commands/types.ts";
import { acceptProfile } from "../users/accept.ts";
import { HomeId } from "@aurora/contracts";
import { z } from "zod";
import { buildApp, type AppDeps } from "../app.ts";
import { readHomes } from "../homes/records.ts";
import type { createLedger } from "../ledger/index.ts";
import { registerMarketHistory } from "../market/history.ts";
import { createMarket, loadMarket } from "../market/reactions.ts";
import { createProjects, type ProjectOptions } from "./index.ts";
import { registerPublicStory } from "./public-story.ts";
import { registerStoryShelf } from "./shelf.ts";
import { loadProjectRecipes } from "./recipe-data.ts";

type StoryRuntimeOptions = Pick<AppDeps, "config" | "db" | "auth"> &
  Pick<ProjectOptions, "ports" | "models" | "prices" | "quote"> & {
    ledger: ReturnType<typeof createLedger>;
    welcomeEnergy?: boolean;
    worksOrigin?: string;
  };

export async function buildStoryRuntime({
  config,
  db,
  auth,
  ports,
  models,
  prices,
  quote,
  ledger,
  welcomeEnergy = false,
  worksOrigin,
}: StoryRuntimeOptions) {
  const story = (await loadProjectRecipes()).find(({ id }) => id === "story");
  if (!story) throw Error("ショートストーリーの品目がありません。");
  const marketData = await loadMarket();
  const market = createMarket(db, ledger, marketData);
  async function grantWelcome({ tx, userId, at }: CommandContext) {
    const [gift] = await tx.query("select 1 from energy_ledger where user_id = $1 and kind = 'grant_gift'", [userId]);
    if (gift) return;
    try {
      await ledger.changeEnergyIn(tx, userId, at, "profile:welcome", {
        kind: "grant_gift",
        ref: "welcome",
        milliEnergy: marketData.economy.free.giftMilliEnergy,
      });
    } catch (error) {
      if (!(error instanceof LedgerError && error.code === "gift_already_granted")) throw error;
    }
  }
  const projects = createProjects({
    db,
    ledger,
    ports,
    recipes: [story],
    onRelease: market.schedule,
    publicWorkUrl: worksOrigin ? (work) => new URL("/works/" + work.id, worksOrigin).href : undefined,
    isFirstSession: ({ view }) => !view.homes.some(({ works }) => works.length > 0),
    prices,
    models,
    quote,
  });
  const app = await buildApp({
    config,
    db,
    auth,
    game: {
      commands: welcomeEnergy
        ? {
            ...projects.commands,
            "profile.accept": acceptProfile(config.consent, grantWelcome),
            async "project.start"(command, context) {
              if (command.type === "project.start" && context.view.homes.some(({ id }) => id === command.homeId)) {
                await grantWelcome(context);
              }
              return projects.commands["project.start"](command, context);
            },
          }
        : projects.commands,
      async projection(tx, id) {
        const view = await readHomes(tx, id);
        return {
          activeHomeId: view.activeHomeId ? HomeId.parse(view.activeHomeId) : undefined,
          homes: view.homes.map((home) => ({
            ...home,
            primitives: ["text"],
            recipes: [story.id],
            recipePrices: prices,
          })),
        };
      },
    },
  });
  registerMarketHistory(app);
  registerStoryShelf(app);
  if (worksOrigin) registerPublicStory(app, worksOrigin, ports.storage);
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
