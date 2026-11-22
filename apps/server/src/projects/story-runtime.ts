import { LedgerError } from "@aurora/core";
import type { CommandContext } from "../commands/types.ts";
import { acceptProfile } from "../users/accept.ts";
import { HomeId, RecipeId } from "@aurora/contracts";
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
import { isSelfContainedPage } from "./page.ts";

type StoryRuntimeOptions = Pick<AppDeps, "config" | "db" | "auth"> &
  Pick<ProjectOptions, "ports" | "models" | "prices" | "quote"> & {
    ledger: ReturnType<typeof createLedger>;
    welcomeEnergy?: boolean;
    worksOrigin?: string;
    officeQuiz?: boolean;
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
  officeQuiz = false,
}: StoryRuntimeOptions) {
  const available = await loadProjectRecipes();
  const story = available.find(({ id }) => id === "story");
  if (!story) throw Error("ショートストーリーの品目がありません。");
  const quizId = RecipeId.parse("quiz");
  const quiz = available.find(({ id }) => id === quizId);
  if (officeQuiz && !quiz) throw Error("診断の品目がありません。");
  const marketData = await loadMarket();
  const quizPrice = marketData.economy.recipePrices.quiz;
  if (officeQuiz && !quizPrice) throw Error("診断の価格がありません。");
  const recipes = officeQuiz && quiz ? [story, { ...quiz, fronts: ["ceo" as const], question: undefined }] : [story];
  const recipePrices = officeQuiz && quizPrice ? { ...prices, quiz: quizPrice } : prices;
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
    recipes,
    onRelease: market.schedule,
    publicWorkUrl: (work) =>
      worksOrigin && work.recipeId === story.id ? new URL("/works/" + work.id, worksOrigin).href : undefined,
    isFirstSession: ({ view }, homeId) => !view.homes.find(({ id }) => id === homeId)?.works.length,
    prices: recipePrices,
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
            primitives: home.front === "ceo" && officeQuiz ? ["text", "code"] : ["text"],
            recipes: home.front === "ceo" ? (officeQuiz ? [quizId] : []) : [story.id],
            recipePrices,
          })),
        };
      },
    },
  });
  registerMarketHistory(app);
  registerStoryShelf(app);
  if (worksOrigin) registerPublicStory(app, worksOrigin, ports.storage);
  if (officeQuiz) {
    app.get("/media/:key/page", { preHandler: app.requireUser }, async (request, reply) => {
      const key = z.object({ key: z.uuid() }).safeParse(request.params);
      if (!key.success) return reply.code(404).send();
      const [work] = await db.query(
        "select 1 from works where user_id = $1 and view ->> 'recipeId' = 'quiz' and view ->> 'state' in ('private', 'released') and view -> 'parts' @> $2::jsonb",
        [request.user?.userId, JSON.stringify([{ id: key.data.key, kind: "html" }])],
      );
      const bytes = work && (await ports.storage.get(key.data.key));
      const html = bytes && Buffer.from(bytes).toString("utf8");
      if (!html || !isSelfContainedPage(html)) return reply.code(404).send();
      return reply
        .header("Cache-Control", "private, no-store")
        .header("X-Content-Type-Options", "nosniff")
        .header(
          "Content-Security-Policy",
          "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; sandbox",
        )
        .type("text/html; charset=utf-8")
        .send(html);
    });
  }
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
