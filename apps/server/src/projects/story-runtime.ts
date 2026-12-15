import { LedgerError } from "@aurora/core";
import type { CommandContext } from "../commands/types.ts";
import { acceptProfile } from "../users/accept.ts";
import { creativeRecipeIds, genreForRecipe, HomeId, RecipeId } from "@aurora/contracts";
import { z } from "zod";
import { buildApp, type AppDeps } from "../app.ts";
import { readHomes } from "../homes/records.ts";
import { hireStaff, loadHiringTerms } from "../homes/hiring.ts";
import type { createLedger } from "../ledger/index.ts";
import { registerMarketHistory } from "../market/history.ts";
import { createMarket, loadMarket } from "../market/reactions.ts";
import { createMarketReviews, type ReviewMode } from "../market/reviews.ts";
import { createProjects, type ProjectOptions } from "./index.ts";
import { registerPublicStory } from "./public-story.ts";
import { registerStoryShelf } from "./shelf.ts";
import { loadProjectRecipes } from "./recipe-data.ts";
import { registerArcade } from "./arcade.ts";
import { registerTown } from "./town.ts";
import { registerHomeScenes } from "./home-scenes.ts";
import { companyPersona, createHarbour, registerHarbourPortraits } from "../harbour/index.ts";
import { createStaff, registerStaffFiles } from "../staff/index.ts";

type StoryRuntimeOptions = Pick<AppDeps, "config" | "db" | "auth"> &
  Pick<ProjectOptions, "ports" | "models" | "prices" | "quote"> & {
    ledger: ReturnType<typeof createLedger>;
    welcomeEnergy?: boolean;
    worksOrigin?: string;
    officeProduction?: boolean;
    reviewMode?: ReviewMode;
    /**
     * 汐灯港をつなぐ。航海記録（名前と進み、会社と社員、家具。T-098）、社員（AIエージェント。T-096）、
     * 港の作品（依頼・文章・街に出す）と相談（T-091）。
     * ローカルの試用（T-081）と、AURORA_LIVE_HARBOUR=1 の実AI（T-084）。
     */
    harbour?: boolean;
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
  officeProduction = false,
  reviewMode,
  harbour: harbourEnabled = false,
}: StoryRuntimeOptions) {
  const available = await loadProjectRecipes();
  const story = available.find(({ id }) => id === "story");
  if (!story) throw Error("ショートストーリーの品目がありません。");
  const quizId = RecipeId.parse("quiz");
  const officeRecipes = officeProduction
    ? [quizId, RecipeId.parse("minigame")].map((id) => {
        const recipe = available.find((entry) => entry.id === id);
        if (!recipe) throw Error(`事務所の品目がありません: ${id}`);
        return { ...recipe, fronts: ["ceo" as const], question: undefined };
      })
    : [];
  const marketData = await loadMarket();
  const atelierRecipes = available.filter(({ id }) => genreForRecipe(id));
  const recipes = [story, ...atelierRecipes, ...officeRecipes];
  const recipePrices = { ...prices };
  for (const { id } of [...officeRecipes, ...atelierRecipes]) {
    const price = marketData.economy.recipePrices[id];
    if (!price) throw Error(`品目の価格がありません: ${id}`);
    recipePrices[id] = price;
  }
  const market = createMarket(db, ledger, marketData);
  const hiring = officeProduction ? await loadHiringTerms() : undefined;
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
  // 社員は生成の関門を使い、関門は社員の止めた頼みの呼び出しを送らない（canRun）。作るのは関門のあと。
  let staff: ReturnType<typeof createStaff> | undefined;
  const projects = createProjects({
    db,
    ledger,
    ports,
    recipes,
    canRun: async (userId, key) => (staff ? staff.canRun(userId, key) : true),
    onRelease: (...args) => reviews.publish(...args),
    marketEvaluation: reviewMode === "model",
    publicWorkUrl: (work) =>
      worksOrigin && (work.recipeId === story.id || genreForRecipe(work.recipeId))
        ? new URL("/works/" + work.id, worksOrigin).href
        : undefined,
    isFirstSession: ({ view }, homeId) => !view.homes.find(({ id }) => id === homeId)?.works.length,
    prices: recipePrices,
    models,
    quote,
  });
  const reviews = createMarketReviews({
    db,
    storage: ports.storage,
    generation: projects.generation,
    market,
    mode: reviewMode,
    model: models.text,
    residentTags: [...new Set(marketData.residents.flatMap(({ tastes }) => Object.keys(tastes)))],
  });
  const harbour = harbourEnabled
    ? createHarbour({
        db,
        ledger,
        generation: projects.generation,
        storage: ports.storage,
        model: models.text,
      })
    : undefined;
  if (harbourEnabled) {
    staff = createStaff({
      db,
      generation: projects.generation,
      storage: ports.storage,
      model: models.text,
      // 社員の人格は、航海記録の会社の社員から作る。会社がなければ頼めない。
      personas: companyPersona,
      ledger,
    });
  }
  const commands = {
    ...projects.commands,
    ...(hiring && { "shop.hire": hireStaff(hiring, ledger) }),
    ...harbour?.commands,
    ...staff?.commands,
  };
  const app = await buildApp({
    config,
    db,
    auth,
    game: {
      commands: welcomeEnergy
        ? {
            ...commands,
            "profile.accept": acceptProfile(config.consent, grantWelcome),
            async "project.start"(command, context) {
              if (command.type === "project.start" && context.view.homes.some(({ id }) => id === command.homeId)) {
                await grantWelcome(context);
              }
              return projects.commands["project.start"](command, context);
            },
          }
        : commands,
      async projection(tx, id) {
        const view = await readHomes(tx, id);
        return {
          activeHomeId: view.activeHomeId ? HomeId.parse(view.activeHomeId) : undefined,
          homes: view.homes.map((home) => ({
            ...home,
            primitives: home.front === "oshi" || officeProduction ? ["text", "code"] : ["text"],
            recipes:
              home.front === "ceo"
                ? officeRecipes.map(({ id }) => id)
                : [story.id, ...atelierRecipes.map(({ id }) => id)],
            recipePrices,
            ...(home.front === "oshi" && worksOrigin ? { canPublishExternal: true } : {}),
          })),
          ...(harbour && { harbour: await harbour.read(tx, id) }),
          ...(staff && { staff: await staff.read(tx, id) }),
        };
      },
    },
  });
  registerMarketHistory(app);
  registerStoryShelf(app);
  if (harbour) registerHarbourPortraits(app, db);
  if (staff) {
    registerStaffFiles(app, db, auth?.mode === "google" ? { writeOrigin: config.publicOrigin } : {});
  }
  if (worksOrigin) registerPublicStory(app, worksOrigin, ports.storage);
  registerArcade(app, db, ports.storage, config.consent);
  await registerTown(app, ports.storage, config, hiring);
  await registerHomeScenes(app, config);
  app.get("/media/:key", { preHandler: app.requireUser }, async (request, reply) => {
    const key = z.object({ key: z.uuid() }).safeParse(request.params);
    if (!key.success) return reply.code(404).send();
    const [row] = await db.query<{ mime: string }>(
      "select result -> 'artifact' ->> 'mime' as mime from generation_jobs where artifact_key = $1 and user_id = $2 and status = 'done'",
      [key.data.key, request.user?.userId],
    );
    if (row?.mime === "application/json") {
      const [plan] = await db.query<{ data: unknown }>(
        `select s.result -> 'data' as data from project_steps s
         join projects p on p.id = s.project_id
         where p.user_id = $1 and p.recipe ->> 'id' = any($2::text[])
           and s.step_id = 'plan' and s.state = 'done' and s.result #>> '{artifact,id}' = $3`,
        [request.user?.userId, creativeRecipeIds, key.data.key],
      );
      if (!plan?.data) return reply.code(404).send();
      return reply
        .header("Cache-Control", "private, no-store")
        .header("X-Content-Type-Options", "nosniff")
        .type("application/json; charset=utf-8")
        .send(plan.data);
    }
    const bytes = row?.mime === "text/plain" && (await ports.storage.get(key.data.key));
    if (!bytes) return reply.code(404).send();
    return reply
      .header("Cache-Control", "private, no-store")
      .header("X-Content-Type-Options", "nosniff")
      .type("text/plain; charset=utf-8")
      .send(Buffer.from(bytes));
  });

  const workers = startWorkers({
    generate: () => projects.generation.workOne(),
    async step() {
      await projects.stepOne();
      await harbour?.workOne();
      await staff?.workOne();
      await reviews.workOne();
      await market.workOne();
    },
    onError: (err) => app.log.error({ err }, "制作処理に失敗しました"),
  });
  app.addHook("onClose", () => workers.close());
  return app;
}

/** 生成の関門の仕事を、同時に走らせる数。関門の待ち行列は、種類ごとの上限（文章は4）でも止める。 */
export const generationLanes = 4;

/**
 * ワーカーを回す（T-104）。
 * - 生成の関門の仕事（AIの呼び出し）は、返事が来るまで時間がかかるので、繰り返しの外で、`lanes` 本まで同時に走らせる。
 *   1本は、取れる仕事がなくなるまで続けて取る。空きがあれば、1回の刻みで1本ずつ足す（暇なときの問い合わせは1回の刻みで1つ）。
 * - 港・社員・市場・作品の手（`step`）は、呼び出しの終わりを待たずに、刻みごとに進める。
 * - `close` は、刻みを止め、走っている呼び出しと手を全部待つ。
 */
export function startWorkers({
  generate,
  step,
  onError,
  lanes = generationLanes,
  tickMs = 150,
}: {
  generate: () => Promise<boolean>;
  step: () => Promise<unknown>;
  onError: (err: unknown) => void;
  lanes?: number;
  tickMs?: number;
}) {
  let closing = false;
  let stepping: Promise<unknown> | undefined;
  const running = new Set<Promise<void>>();

  function addLane() {
    const lane: Promise<void> = (async () => {
      while (!closing && (await generate()));
    })()
      .catch(onError)
      .finally(() => running.delete(lane));
    running.add(lane);
  }

  const timer = setInterval(() => {
    if (closing) return;
    if (running.size < lanes) addLane();
    if (stepping) return;
    stepping = step()
      .catch(onError)
      .finally(() => {
        stepping = undefined;
      });
  }, tickMs);

  return {
    /** いま走っている呼び出しの本数。 */
    get generating() {
      return running.size;
    },
    async close() {
      closing = true;
      clearInterval(timer);
      await Promise.all([stepping, ...running]);
    },
  };
}
