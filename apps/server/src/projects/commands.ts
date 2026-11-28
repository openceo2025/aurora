import { randomUUID } from "node:crypto";
import {
  genreForRecipe,
  ProjectId,
  QuestionView,
  WorkView,
  type Economy,
  type HomeId,
  type Recipe,
} from "@aurora/contracts";
import { LedgerError, chooseRecipe, eligibleRecipe } from "@aurora/core";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { projectById, questionFor, type ProjectRecord } from "./records.ts";

type Ledger = Pick<ReturnType<typeof createLedger>, "changeEnergyIn">;
export type ProjectPrices = Economy["recipePrices"];

interface CommandOptions {
  ledger: Ledger;
  recipes: readonly Recipe[];
  prices: ProjectPrices;
  publicWorkUrl?(work: WorkView): string | undefined;
  onRelease?(context: CommandContext, work: WorkView, recipe: Recipe): Promise<void>;
  isFirstSession?(context: CommandContext, homeId: HomeId): boolean | Promise<boolean>;
}

export async function resolveQuestion(
  context: Pick<CommandContext, "tx" | "emit">,
  project: ProjectRecord,
  question: QuestionView,
  optionId: string,
  by: "user" | "agent",
) {
  await context.tx.query("update questions set choice = $2 where project_id = $1", [project.id, optionId]);
  await context.tx.query("update projects set state = 'running' where id = $1", [project.id]);
  await context.emit({ type: "question.resolved", questionId: question.id, optionId, by }, project.homeId);
}

export function projectCommands({ ledger, recipes, prices, isFirstSession, onRelease, publicWorkUrl }: CommandOptions) {
  return {
    "project.start": commandHandler("project.start", async (command, context) => {
      const home = context.view.homes.find(({ id }) => id === command.homeId);
      if (!home) return failure("not_found");
      const firstSession = (await isFirstSession?.(context, home.id)) ?? false;
      const candidates = recipes.filter(
        (recipe) => home.recipes.includes(recipe.id) || (firstSession && recipe.firstSession),
      );
      const recipe =
        command.recipeId === "omakase"
          ? chooseRecipe(home, candidates)
          : candidates.find(({ id }) => id === command.recipeId);
      if (!recipe || !eligibleRecipe(home, recipe)) return failure("locked");

      const agents = [...new Set(command.agentIds ?? [home.leadAgentId])];
      if (agents.length === 0) return failure("invalid");
      if (agents.some((id) => !home.agents.some((agent) => agent.id === id))) return failure("not_found");
      if (home.front === "ceo") {
        if (
          agents.some(
            (id) => id !== home.leadAgentId && !home.agents.some((agent) => agent.id === id && agent.role === "staff"),
          )
        )
          return failure("not_found");
        const occupied = home.projects.some(
          (project) =>
            (project.state === "running" || project.state === "waiting_answer") &&
            project.agentIds.some((id) => agents.includes(id)),
        );
        if (occupied) return { ok: false, code: "locked", message: "その担当は制作中です。空いている担当を選べます。" };
      }
      const genre = genreForRecipe(recipe.id);
      if (
        genre &&
        (agents.length !== 1 ||
          agents[0] !== home.leadAgentId ||
          home.projects.some(({ state }) => state === "running" || state === "waiting_answer"))
      )
        return failure("locked");
      const price = prices[recipe.id]?.[command.quality];
      if (price === undefined) return failure("locked");
      if (command.expectedMilliEnergy !== undefined && command.expectedMilliEnergy !== price) {
        return {
          ok: false,
          code: "invalid",
          message: "必要なエネルギーが変わりました。画面を読み込み直してください。",
        };
      }
      const id = ProjectId.parse(randomUUID());
      let reservation;
      try {
        reservation = await ledger.changeEnergyIn(context.tx, context.userId, context.at, `project:${id}:reserve`, {
          kind: "reserve",
          ref: `project:${id}`,
          milliEnergy: price,
        });
      } catch (error) {
        if (error instanceof LedgerError && error.code === "not_enough_energy") {
          return { ok: false, code: "not_enough_energy", message: "作品を作るエネルギーが足りません。" };
        }
        throw error;
      }

      await context.tx.query(
        `insert into projects (id,user_id,home_id,recipe,quality,title,brief,agent_ids,started_at,first_session,reserved_id,
          price_milli_energy,state) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'running')`,
        [
          id,
          context.userId,
          home.id,
          JSON.stringify(recipe),
          command.quality,
          recipe.name,
          genre
            ? JSON.stringify({
                material: command.brief?.trim() ?? "",
                look: home.agents.find(({ id }) => id === home.leadAgentId)?.look.id,
                genre,
              })
            : (command.brief ?? ""),
          JSON.stringify(agents),
          context.at,
          firstSession,
          reservation.id,
          price,
        ],
      );
      await context.emit({ type: "project.started", projectId: id, recipeId: recipe.id, agentIds: agents }, home.id);
      return { ok: true, data: { projectId: id } };
    }),

    "question.answer": commandHandler("question.answer", async (command, context) => {
      const [row] = await context.tx.query<{ id: string }>(
        "select p.id from projects p join questions q on p.id = q.project_id where p.user_id = $1 and q.id = $2",
        [context.userId, command.questionId],
      );
      if (!row) return failure("not_found");
      const project = await projectById(context.tx, ProjectId.parse(row.id), true);
      if (!project) return failure("not_found");
      const question = await questionFor(context.tx, project.id);
      if (!question || question.choice !== null || project.status !== "waiting_answer") return failure("locked");
      const expired = Date.parse(question.view.expiresAt) <= Date.parse(context.at);
      const optionId = expired || command.optionId === "omakase" ? question.view.recommended : command.optionId;
      if (!question.view.options.some(({ id }) => id === optionId)) return failure("invalid");
      await resolveQuestion(
        context,
        project,
        question.view,
        optionId,
        expired || command.optionId === "omakase" ? "agent" : "user",
      );
      return { ok: true, data: { optionId } };
    }),

    "work.release": commandHandler("work.release", async ({ workId }, context) => {
      const [row] = await context.tx.query<{ view: unknown; recipe: Recipe }>(
        `select w.view, p.recipe from works w join projects p on w.project_id = p.id
          where w.id = $1 and w.user_id = $2 for update of w`,
        [workId, context.userId],
      );
      if (!row) return failure("not_found");
      const work = WorkView.parse(row.view);
      if (work.state === "blocked") return failure("locked");
      if (work.state === "released") return { ok: true, data: { workId } };
      const publicUrl = genreForRecipe(work.recipeId) ? undefined : publicWorkUrl?.(work);
      await context.tx.query("update works set view = $2 where id = $1", [
        workId,
        JSON.stringify({ ...work, state: "released", releasedAt: context.at, venue: row.recipe.venue, publicUrl }),
      ]);
      await onRelease?.(context, work, row.recipe);
      await context.emit({ type: "work.released", workId, venue: row.recipe.venue, publicUrl }, work.homeId);
      return { ok: true, data: { workId } };
    }),

    "work.publish_external": commandHandler("work.publish_external", async ({ workId }, context) => {
      const [row] = await context.tx.query<{ view: unknown }>(
        "select view from works where id = $1 and user_id = $2 for update",
        [workId, context.userId],
      );
      if (!row) return failure("not_found");
      const work = WorkView.parse(row.view);
      if (!genreForRecipe(work.recipeId) || work.state !== "released" || !work.review) return failure("locked");
      if (work.publicUrl) return { ok: true, data: { workId } };
      const publicUrl = publicWorkUrl?.(work);
      if (!publicUrl) return { ok: false, code: "locked", message: "この環境では外部への公開を利用できません。" };
      await context.tx.query("update works set view = $2 where id = $1", [
        workId,
        JSON.stringify({ ...work, publicUrl }),
      ]);
      await context.emit({ type: "work.external_published", workId, publicUrl }, work.homeId);
      return { ok: true, data: { workId } };
    }),

    "work.withdraw": commandHandler("work.withdraw", async ({ workId }, context) => {
      const [row] = await context.tx.query<{ view: unknown }>(
        "select view from works where id = $1 and user_id = $2 for update",
        [workId, context.userId],
      );
      if (!row) return failure("not_found");
      const work = WorkView.parse(row.view);
      if (work.state === "released") {
        await context.tx.query("update works set view = $2 where id = $1", [
          workId,
          JSON.stringify({ ...work, state: "private", releasedAt: undefined, venue: undefined, publicUrl: undefined }),
        ]);
        await context.tx.query("delete from market_reactions where work_id = $1 and delivered_at is null", [workId]);
        await context.emit({ type: "work.withdrawn", workId }, work.homeId);
      }
      return { ok: true, data: { workId } };
    }),
  };
}
