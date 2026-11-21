import { HomeId } from "@aurora/contracts";
import { z } from "zod";
import { buildApp, type AppDeps } from "../app.ts";
import { readHomes } from "../homes/records.ts";
import type { createLedger } from "../ledger/index.ts";
import { registerMarketHistory } from "../market/history.ts";
import { createMarket, loadMarket } from "../market/reactions.ts";
import { createProjects, type ProjectOptions } from "./index.ts";
import { registerStoryShelf } from "./shelf.ts";
import { loadProjectRecipes } from "./recipe-data.ts";

type StoryRuntimeOptions = Pick<AppDeps, "config" | "db" | "auth"> &
  Pick<ProjectOptions, "ports" | "models" | "prices" | "quote"> & {
    ledger: ReturnType<typeof createLedger>;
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
}: StoryRuntimeOptions) {
  const story = (await loadProjectRecipes()).find(({ id }) => id === "story");
  if (!story) throw Error("ショートストーリーの品目がありません。");
  const market = createMarket(db, ledger, await loadMarket());
  const projects = createProjects({
    db,
    ledger,
    ports,
    recipes: [story],
    onRelease: market.schedule,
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
