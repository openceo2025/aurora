import {
  AgentId,
  ArtifactRef,
  HomeId,
  IsoTime,
  MilliEnergy,
  ProjectId,
  Quality,
  QuestionView,
  Recipe,
  StepId,
  UserId,
  WorkId,
  WorkView,
  type ProjectView,
} from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";

export const ProjectRecord = z.object({
  id: ProjectId,
  userId: UserId,
  homeId: HomeId,
  recipe: Recipe,
  quality: Quality,
  title: z.string(),
  brief: z.string(),
  agents: z.array(AgentId).min(1),
  startedAt: IsoTime,
  firstSession: z.boolean(),
  reservedId: z.uuid(),
  price: MilliEnergy.nonnegative(),
  status: z.enum(["running", "waiting_answer", "completed", "failed"]),
  workId: WorkId.nullable(),
});
export type ProjectRecord = z.infer<typeof ProjectRecord>;

const StepResult = z.object({ artifact: ArtifactRef.optional(), data: z.unknown().optional() });
export type StepResult = z.infer<typeof StepResult>;

const StepRecord = z.object({
  stepId: StepId,
  index: z.number().int().nonnegative(),
  attempt: z.number().int().min(1).max(3),
  state: z.enum(["running", "done", "failed"]),
  input: z.string().nullable(),
  result: StepResult.nullable(),
});
export type StepRecord = z.infer<typeof StepRecord>;

const ProjectionColumns = `id, user_id as "userId", home_id as "homeId", recipe, quality, title, brief,
  agent_ids as agents, to_char(started_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "startedAt",
  first_session as "firstSession", reserved_id as "reservedId", price_milli_energy as price, state as status, work_id as "workId"`;

export async function projectById(tx: Queryable, id: ProjectId, wait = false) {
  const [row] = await tx.query(
    `select ${ProjectionColumns} from projects where id = $1 for update ${wait ? "" : "skip locked"}`,
    [id],
  );
  return row && ProjectRecord.parse(row);
}

export async function stages(tx: Queryable, id: ProjectId): Promise<StepRecord[]> {
  return z
    .array(StepRecord)
    .parse(
      await tx.query(
        'select step_id as "stepId", item_index as index, attempt, state, input, result from project_steps where project_id = $1 order by item_index',
        [id],
      ),
    );
}

const Question = z.object({ view: QuestionView, choice: z.string().nullable() });

export async function questionFor(tx: Queryable, id: ProjectId) {
  const [row] = await tx.query("select view, choice from questions where project_id = $1", [id]);
  return row && Question.parse(row);
}

export function stageKey(projectId: ProjectId, step: Pick<StepRecord, "stepId" | "index" | "attempt">) {
  return `project:${projectId}:${step.stepId}:${step.index}:${step.attempt}`;
}

export async function readProjectViews(tx: Queryable, userId: UserId, homeId: HomeId) {
  const records = z
    .array(ProjectRecord)
    .parse(
      await tx.query(
        `select ${ProjectionColumns} from projects where user_id = $1 and home_id = $2 order by started_at, id`,
        [userId, homeId],
      ),
    );
  const projects: ProjectView[] = [];
  const questions: QuestionView[] = [];
  for (const project of records) {
    const rows = await stages(tx, project.id);
    const question = await questionFor(tx, project.id);
    if (project.status === "waiting_answer" && question?.choice === null) questions.push(question.view);
    projects.push({
      id: project.id,
      recipeId: project.recipe.id,
      quality: project.quality,
      title: project.title,
      state: project.status,
      agentIds: project.agents,
      startedAt: project.startedAt,
      workId: project.workId ?? undefined,
      steps: project.recipe.steps.flatMap((step) =>
        rows
          .filter(({ stepId }) => stepId === step.id)
          .map((row) => ({
            id: row.stepId,
            label: step.label,
            index: step.fanOut ? row.index : undefined,
            state: row.state,
            agentId: project.agents[row.index % project.agents.length],
            preview: row.result?.artifact,
            ratio: row.state === "done" ? 1 : undefined,
          })),
      ),
    });
  }
  const works = (
    await tx.query<{ view: unknown }>(
      "select view from works where user_id = $1 and home_id = $2 order by view ->> 'completedAt' desc, id limit 30",
      [userId, homeId],
    )
  ).map(({ view }) => WorkView.parse(view));
  return { projects, questions, works };
}
