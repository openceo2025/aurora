import { randomUUID } from "node:crypto";
import {
  genreForRecipe,
  ProjectId,
  QuestionView,
  WorkView,
  type Activity,
  type Event,
  type HomeId,
  type Ports,
  type Recipe,
  type RecipeStep,
} from "@aurora/contracts";
import { planWorkflow, validateRecipe } from "@aurora/core";
import { deserialize, serialize } from "node:v8";
import type { CommandContext } from "../commands/types.ts";
import type { Db, Queryable } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { createGateway, type GatewayOptions } from "../gateway/index.ts";
import { GenerationRequest } from "../gateway/requests.ts";
import { GenerationError, Outcome } from "../jobs/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { lockWallet } from "../ledger/records.ts";
import { projectCommands, resolveQuestion, type ProjectPrices } from "./commands.ts";
import { ModerationDenied, makeStepRequest, readStepResult, type MediaModels } from "./generate.ts";
import { projectById, questionFor, stageKey, stages, type ProjectRecord, type StepRecord } from "./records.ts";

type Ledger = Pick<ReturnType<typeof createLedger>, "changeEnergyIn" | "changeEnergy">;
type Emit = (event: Event, homeId?: HomeId) => Promise<void>;

export interface ProjectOptions {
  db: Db;
  ledger: Ledger;
  ports: Ports;
  recipes: readonly Recipe[];
  prices: ProjectPrices;
  models: MediaModels;
  quote: GatewayOptions["quote"];
  isStopped?: GatewayOptions["isStopped"];
  marketEvaluation?: boolean;
  publicWorkUrl?(work: WorkView): string | undefined;
  onRelease?(context: CommandContext, work: WorkView, recipe: Recipe): Promise<void>;
  isFirstSession?(context: CommandContext, homeId: HomeId): boolean | Promise<boolean>;
  readPrompt?(file: string): Promise<string>;
  now?: () => Date;
}

const activity: Record<RecipeStep["kind"], Activity> = {
  plan: "thinking",
  write: "writing",
  code: "coding",
  image: "drawing",
  music: "composing",
  voice: "recording",
  compose: "editing",
  assemble: "editing",
  moderate: "reviewing",
};

type DispatchStep = { project: ProjectRecord; step: StepRecord };
type Advance = DispatchStep | boolean;

export function createProjects({
  db,
  ledger,
  ports,
  recipes,
  prices,
  models,
  quote,
  isStopped,
  marketEvaluation = false,
  isFirstSession,
  onRelease,
  publicWorkUrl,
  readPrompt,
  now = () => new Date(),
}: ProjectOptions) {
  for (const recipe of recipes) validateRecipe(recipe);
  const gateway = createGateway({
    db,
    ledger,
    ports,
    now,
    isStopped,
    async quote(userId, input) {
      // 作品の価格は開始時に1回予約し、段では原価だけを記録する。
      return { ...(await quote(userId, input)), reserveMilliEnergy: 0 };
    },
    async canRun(userId, key) {
      if (key.startsWith("market-review:")) {
        if (!marketEvaluation) return false;
        const [work] = await db.query(
          "select id from works where id = $1 and user_id = $2 and view ->> 'state' = 'released'",
          [key.slice("market-review:".length), userId],
        );
        return Boolean(work);
      }
      const match = /^project:([0-9a-f-]{36}):/.exec(key);
      if (!match) return true;
      const [project] = await db.query(
        "select id from projects where id = $1 and user_id = $2 and state in ('running','waiting_answer')",
        [match[1], userId],
      );
      return Boolean(project);
    },
    async appendOutcome() {},
  });

  async function failProject(tx: Queryable, project: ProjectRecord, at: string, emit: Emit) {
    const released = await ledger.changeEnergyIn(tx, project.userId, at, `project:${project.id}:release`, {
      kind: "release",
      reservationId: project.reservedId,
    });
    await tx.query("update projects set state = 'failed' where id = $1", [project.id]);
    await emit({ type: "project.failed", projectId: project.id, refundedMilliEnergy: released.milliEnergy });
    const agentId = project.agents[0];
    if (agentId)
      await emit({ type: "agent.activity", agentId, activity: "troubled", note: "作品を完成できませんでした。" });
  }

  async function complete(
    tx: Queryable,
    project: ProjectRecord,
    rows: StepRecord[],
    at: string,
    emit: Emit,
    state: "private" | "blocked" = "private",
  ) {
    const parts = project.recipe.steps
      .filter(({ kind }) => kind !== "plan" && kind !== "moderate")
      .flatMap((step) =>
        rows.flatMap((row) => (row.stepId === step.id && row.result?.artifact ? [row.result.artifact] : [])),
      );
    if (parts.length === 0) {
      await failProject(tx, project, at, emit);
      return;
    }
    const page = rows.find(({ result }) => result?.artifact?.kind === "html")?.result?.data;
    const planTitle = genreForRecipe(project.recipe.id) && rows.find(({ stepId }) => stepId === "plan")?.result?.data;
    const title =
      page && typeof page === "object" && "title" in page && typeof page.title === "string"
        ? page.title
        : planTitle && typeof planTitle === "object" && "title" in planTitle && typeof planTitle.title === "string"
          ? planTitle.title
          : project.title;
    const work = WorkView.parse({
      id: randomUUID(),
      homeId: project.homeId,
      recipeId: project.recipe.id,
      title,
      viewer: project.recipe.viewer,
      cover: parts.find((part) => part.kind === "image"),
      parts,
      agentIds: project.agents,
      state,
      completedAt: at,
      residents: { views: 0, likes: 0, buys: 0 },
      humans: { views: 0, likes: 0, buys: 0 },
      coins: 0,
    });
    if (state === "blocked") {
      await ledger.changeEnergyIn(tx, project.userId, at, `project:${project.id}:release`, {
        kind: "release",
        reservationId: project.reservedId,
      });
    } else {
      await ledger.changeEnergyIn(tx, project.userId, at, `project:${project.id}:settle`, {
        kind: "settle",
        reservationId: project.reservedId,
        actualMilliEnergy: project.price,
        costMicroUsd: 0,
      });
    }
    await tx.query("insert into works (project_id,id,user_id,home_id,view) values ($1,$2,$3,$4,$5)", [
      project.id,
      work.id,
      project.userId,
      project.homeId,
      JSON.stringify(work),
    ]);
    await tx.query("update projects set state = 'completed', work_id = $2 where id = $1", [project.id, work.id]);
    await emit({ type: "work.completed", projectId: project.id, work });
    const agentId = project.agents[0];
    if (agentId)
      await emit({
        type: "agent.activity",
        agentId,
        activity: state === "blocked" ? "troubled" : "celebrating",
        note: state === "blocked" ? "公開の検査に通らなかったため、拠点に残しました。" : "作品ができました。",
      });
  }

  async function finishStep(
    tx: Queryable,
    project: ProjectRecord,
    step: RecipeStep,
    row: StepRecord,
    outcome: Outcome,
    at: string,
    emit: Emit,
  ) {
    const index = step.fanOut ? row.index : undefined;
    const ref = { projectId: project.id, stepId: row.stepId, index };
    let denied = false;
    const result = outcome.ok
      ? await readStepResult(project, step, outcome, ports.storage).catch((error: unknown) => {
          denied = error instanceof ModerationDenied;
          return undefined;
        })
      : undefined;
    if (result) {
      await tx.query(
        `update project_steps set state = 'done', result = $4, input = null where project_id = $1 and step_id = $2 and item_index = $3`,
        [project.id, row.stepId, row.index, JSON.stringify(result)],
      );
      if (result.artifact) await emit({ type: "step.progress", ...ref, ratio: 1, preview: result.artifact });
      await emit({ type: "step.completed", ...ref, preview: result.artifact });
      return;
    }
    const willRetry = !denied && row.attempt < 3 && (outcome.ok || outcome.code === "provider_failed");
    await emit({ type: "step.failed", ...ref, willRetry });
    if (willRetry) {
      await tx.query(
        "update project_steps set attempt = attempt + 1 where project_id = $1 and step_id = $2 and item_index = $3",
        [project.id, row.stepId, row.index],
      );
      const agentId = project.agents[row.index % project.agents.length];
      await emit({ type: "step.started", ...ref, label: step.label, agentId });
    } else {
      await tx.query(
        "update project_steps set state = 'failed', input = null where project_id = $1 and step_id = $2 and item_index = $3",
        [project.id, row.stepId, row.index],
      );
      if (denied && step.kind === "moderate") {
        await complete(tx, project, await stages(tx, project.id), at, emit, "blocked");
      } else {
        await failProject(tx, project, at, emit);
      }
    }
  }

  async function advance(id: ProjectId): Promise<Advance> {
    return db.transaction(async (tx) => {
      await tx.exec("set transaction isolation level read committed");
      const project = await projectById(tx, id);
      if (!project || !["running", "waiting_answer"].includes(project.status)) return false;
      await lockWallet(tx, project.userId);
      const at = now().toISOString();
      const emit: Emit = async (event, homeId = project.homeId) => {
        await appendEvent(tx, project.userId, at, event, homeId);
      };
      const question = await questionFor(tx, id);

      if (project.status === "waiting_answer") {
        if (!question || Date.parse(at) < Date.parse(question.view.expiresAt)) return false;
        await resolveQuestion({ tx, emit }, project, question.view, question.view.recommended, "agent");
        return true;
      }

      const rows = await stages(tx, id);
      for (const row of rows) {
        if (row.state !== "running") continue;
        const step = project.recipe.steps.find(({ id }) => id === row.stepId);
        if (!step) throw new Error("品目の段が見つかりません。");
        const [job] = await tx.query<{ result: unknown }>(
          "select result from generation_jobs where user_id = $1 and idempotency_key = $2",
          [project.userId, stageKey(id, row)],
        );
        if (!job) return { project, step: row };
        if (job.result !== null) {
          await finishStep(tx, project, step, row, Outcome.parse(job.result), at, emit);
          return true;
        }
      }

      let next;
      try {
        next = planWorkflow(
          project.recipe,
          rows.map((row) => ({
            stepId: row.stepId,
            index: row.index,
            done: row.state === "done",
            data: row.result?.data,
          })),
          Boolean(question?.choice),
        );
      } catch {
        await failProject(tx, project, at, emit);
        return true;
      }
      if (next.ask && project.recipe.question) {
        const options = project.recipe.question.options ?? [
          { id: "recommended", label: "おすすめの雰囲気" },
          { id: "different", label: "違う雰囲気" },
        ];
        const view = QuestionView.parse({
          id: randomUUID(),
          projectId: id,
          agentId: project.agents[0],
          prompt: project.recipe.question.prompt,
          options,
          recommended: options[0]?.id,
          expiresAt: new Date(Date.parse(at) + (project.firstSession ? 20_000 : 30 * 60_000)).toISOString(),
        });
        await tx.query("insert into questions (project_id,id,view) values ($1,$2,$3)", [
          id,
          view.id,
          JSON.stringify(view),
        ]);
        await tx.query("update projects set state = 'waiting_answer' where id = $1", [id]);
        await emit({ type: "question.asked", question: view });
        return true;
      }

      if (next.complete) {
        await complete(tx, project, rows, at, emit);
        return true;
      }
      if (next.ready.length === 0) return false;

      // 先に段と本物の開始イベントを確定し、その後に冪等キーで生成を登録する。
      for (const { step, index, item } of next.ready) {
        const agentId = project.agents[index % project.agents.length];
        const ref = { projectId: id, stepId: step.id, index: step.fanOut ? index : undefined };
        let input: string | null = null;
        if (step.kind !== "assemble") {
          try {
            const request = GenerationRequest.parse(
              await makeStepRequest(
                project,
                step,
                rows,
                item,
                question?.choice ?? null,
                models,
                ports.storage,
                readPrompt,
              ),
            );
            input = serialize(request).toString("base64");
          } catch {
            await emit({ type: "step.failed", ...ref, willRetry: false });
            await failProject(tx, project, at, emit);
            return true;
          }
        }
        await tx.query(
          `insert into project_steps (project_id,step_id,item_index,attempt,state,input)
           values ($1,$2,$3,1,$4,$5)`,
          [id, step.id, index, input ? "running" : "done", input ? JSON.stringify(input) : null],
        );
        await emit({ type: "step.started", ...ref, label: step.label, agentId });
        if (agentId)
          await emit({
            type: "agent.activity",
            agentId,
            activity: activity[step.kind],
            note: step.label,
            projectId: id,
            stepId: step.id,
          });
        if (!input) await emit({ type: "step.completed", ...ref });
      }
      return true;
    });
  }

  async function submit({ project, step }: DispatchStep) {
    if (!step.input) throw new Error("段の入力が見つかりません。");
    const request = GenerationRequest.parse(deserialize(Buffer.from(step.input, "base64")));
    try {
      await gateway.submit(project.userId, stageKey(project.id, step), request);
    } catch (error) {
      if (!(error instanceof GenerationError)) throw error;
      await db.transaction(async (tx) => {
        await tx.exec("set transaction isolation level read committed");
        const current = await projectById(tx, project.id, true);
        if (current?.status !== "running") return;
        await lockWallet(tx, current.userId);
        const matching = (await stages(tx, project.id)).find(
          (row) => row.stepId === step.stepId && row.index === step.index,
        );
        const kind = project.recipe.steps.find(({ id }) => id === step.stepId);
        if (!kind || matching?.state !== "running" || matching.attempt !== step.attempt) return;
        const at = now().toISOString();
        await finishStep(tx, current, kind, matching, { ok: false, code: error.code }, at, async (event) => {
          await appendEvent(tx, current.userId, at, event, current.homeId);
        });
      });
    }
  }

  let lastAdvanced: string | undefined;
  return {
    generation: gateway,
    commands: projectCommands({ ledger, recipes, prices, isFirstSession, onRelease, publicWorkUrl }),
    async workOne(): Promise<boolean> {
      const generated = await gateway.workOne();
      const active = await db.query<{ id: string }>(
        "select id from projects where state in ('running','waiting_answer') order by started_at, id",
      );
      const after = active.findIndex(({ id }) => id === lastAdvanced) + 1;
      for (const row of [...active.slice(after), ...active.slice(0, after)]) {
        const next = await advance(ProjectId.parse(row.id));
        if (typeof next === "object") {
          await submit(next);
          lastAdvanced = row.id;
          return true;
        }
        if (next) {
          lastAdvanced = row.id;
          return true;
        }
      }
      return generated;
    },
  };
}
