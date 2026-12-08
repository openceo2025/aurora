import {
  HarbourCompanyId,
  IsoTime,
  StaffFileView,
  StaffRunId,
  StaffRunState,
  StaffRunView,
  StaffStopReason,
  StaffTool,
  StaffView,
  StaffWorkId,
  StaffWorkView,
  type UserId,
} from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";
import { ToolCall } from "../gateway/requests.ts";
import { StaffPersona } from "./persona.ts";

const iso = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const runColumns = `id, work_id as "workId", company_id as "companyId", state, ask, reply,
  stop_reason as "stopReason", failure, persona, ${iso("started_at")} as "startedAt",
  ${iso("updated_at")} as "updatedAt"`;

/** 頼みの行。 */
export const RunRow = z.object({
  id: StaffRunId,
  workId: StaffWorkId,
  companyId: HarbourCompanyId,
  state: StaffRunState,
  ask: z.string(),
  reply: z.string(),
  stopReason: StaffStopReason.nullable(),
  failure: z.string().nullable(),
  /** 頼んだときの社員の人格。T-098 より前の頼みは null。 */
  persona: StaffPersona.nullable(),
  startedAt: IsoTime,
  updatedAt: IsoTime,
});
export type RunRow = z.infer<typeof RunRow>;

/** 発言の行。利用者の頼み、社員の返事（呼んだ道具つき）、道具の返事。 */
export const MessageRow = z.object({
  seq: z.number().int().positive(),
  role: z.enum(["user", "assistant", "tool"]),
  content: z.string(),
  toolCalls: z.array(ToolCall).nullable(),
  replyTo: z.number().int().positive().nullable(),
  callIndex: z.number().int().nonnegative().nullable(),
  toolCallId: z.string().nullable(),
  tool: z.string().nullable(),
  path: z.string().nullable(),
  ok: z.boolean().nullable(),
  createdAt: IsoTime,
});
export type MessageRow = z.infer<typeof MessageRow>;

/** 本人の頼みを1つ読む。lock で行を押さえる（同じ頼みを同時に進めない）。 */
export async function runFor(tx: Queryable, userId: UserId, id: StaffRunId, lock = false) {
  const [row] = await tx.query(
    `select ${runColumns} from staff_runs where user_id = $1 and id = $2 ${lock ? "for update" : ""}`,
    [userId, id],
  );
  return row === undefined ? undefined : RunRow.parse(row);
}

/** 頼みの発言を、順に読む。 */
export async function messagesFor(tx: Queryable, userId: UserId, runId: StaffRunId) {
  const rows = await tx.query(
    `select seq, role, content, tool_calls as "toolCalls", reply_to as "replyTo", call_index as "callIndex",
       tool_call_id as "toolCallId", tool, path, ok, ${iso("created_at")} as "createdAt"
     from staff_messages where user_id = $1 and run_id = $2 order by seq`,
    [userId, runId],
  );
  return z.array(MessageRow).parse(rows);
}

/** 使った道具の流れ。机の道具でない名前（モデルの書き間違い）は、画面に出さない。 */
function stepsOf(rows: readonly Pick<MessageRow, "tool" | "path" | "ok" | "createdAt">[]) {
  return rows.flatMap(({ tool, path, ok, createdAt }) => {
    const known = StaffTool.safeParse(tool);
    if (!known.success) return [];
    return [{ tool: known.data, ...(path ? { path } : {}), ok: ok === true, at: createdAt }];
  });
}

export function runView(run: RunRow, steps: readonly Pick<MessageRow, "tool" | "path" | "ok" | "createdAt">[]) {
  return StaffRunView.parse({
    id: run.id,
    companyId: run.companyId,
    workId: run.workId,
    state: run.state,
    ask: run.ask,
    reply: run.reply,
    ...(run.stopReason ? { stopReason: run.stopReason } : {}),
    ...(run.failure ? { failure: run.failure } : {}),
    steps: stepsOf(steps),
    startedAt: run.startedAt,
    updatedAt: run.updatedAt,
  });
}

/** 頼みの写し。出来事に入れる。 */
export async function runViewFor(tx: Queryable, userId: UserId, id: StaffRunId) {
  const run = await runFor(tx, userId, id);
  if (!run) throw new Error("頼みを読み直せませんでした。");
  const rows = await tx.query(
    `select tool, path, ok, ${iso("created_at")} as "createdAt" from staff_messages
     where user_id = $1 and run_id = $2 and role = 'tool' order by seq`,
    [userId, id],
  );
  return runView(run, z.array(MessageRow.pick({ tool: true, path: true, ok: true, createdAt: true })).parse(rows));
}

const FileRow = StaffFileView;

/** 作品のファイルの、最新の版（パスの順）。 */
export async function latestFiles(tx: Queryable, userId: UserId, workIds: readonly StaffWorkId[]) {
  if (workIds.length === 0) return [];
  const rows = await tx.query(
    `select distinct on (work_id, path) work_id as "workId", path, version, char_length(content) as chars,
       ${iso("created_at")} as "updatedAt"
     from staff_files where user_id = $1 and work_id = any($2::uuid[])
     order by work_id, path, version desc`,
    [userId, workIds],
  );
  return z.array(FileRow).parse(rows);
}

/** ファイルの最新の版を、中身つきで読む。 */
export async function readFile(tx: Queryable, userId: UserId, workId: StaffWorkId, path: string) {
  const [row] = await tx.query(
    `select version, content from staff_files where user_id = $1 and work_id = $2 and path = $3
     order by version desc limit 1`,
    [userId, workId, path],
  );
  return row === undefined
    ? undefined
    : z.object({ version: z.number().int().positive(), content: z.string() }).parse(row);
}

const WorkRow = z.object({
  id: StaffWorkId,
  companyId: HarbourCompanyId,
  title: z.string(),
  releasedAt: IsoTime.nullable(),
  createdAt: IsoTime,
  updatedAt: IsoTime,
});

const workColumns = `id, company_id as "companyId", title, ${iso("released_at")} as "releasedAt",
  ${iso("created_at")} as "createdAt", ${iso("updated_at")} as "updatedAt"`;

/** 作品の写し（ファイルは最新の版の一覧だけ）。 */
export function workView(work: z.infer<typeof WorkRow>, files: readonly StaffFileView[]) {
  const { releasedAt, ...rest } = work;
  return StaffWorkView.parse({ ...rest, ...(releasedAt ? { releasedAt } : {}), files });
}

/** 作品の写しを1つ読む。出来事に入れる。 */
export async function workViewFor(tx: Queryable, userId: UserId, id: StaffWorkId) {
  const work = await workFor(tx, userId, id);
  if (!work) throw new Error("作品を読み直せませんでした。");
  return workView(work, await latestFiles(tx, userId, [id]));
}

/** 本人の作品を1つ読む。lock で行を押さえる。 */
export async function workFor(tx: Queryable, userId: UserId, id: StaffWorkId, lock = false) {
  const [row] = await tx.query(
    `select ${workColumns} from staff_works where user_id = $1 and id = $2 ${lock ? "for update" : ""}`,
    [userId, id],
  );
  return row === undefined ? undefined : WorkRow.parse(row);
}

/** 作品の前の頼み（新しい順に limit まで）。 */
export async function pastRuns(tx: Queryable, userId: UserId, workId: StaffWorkId, limit: number) {
  const rows = await tx.query(
    `select ask, reply, state from staff_runs where user_id = $1 and work_id = $2
     order by started_at desc, id desc limit $3`,
    [userId, workId, limit],
  );
  return z.array(z.object({ ask: z.string(), reply: z.string(), state: StaffRunState })).parse(rows);
}

/** 写しの staff。本人の作品と頼み（どちらも新しい順に20まで）。 */
export async function readStaff(tx: Queryable, userId: UserId): Promise<StaffView> {
  const works = z
    .array(WorkRow)
    .parse(
      await tx.query(
        `select ${workColumns} from staff_works where user_id = $1 order by updated_at desc, id desc limit 20`,
        [userId],
      ),
    );
  const files = await latestFiles(
    tx,
    userId,
    works.map(({ id }) => id),
  );
  const runs = z
    .array(RunRow)
    .parse(
      await tx.query(
        `select ${runColumns} from staff_runs where user_id = $1 order by started_at desc, id desc limit 20`,
        [userId],
      ),
    );
  const steps = z
    .array(MessageRow.pick({ tool: true, path: true, ok: true, createdAt: true }).extend({ runId: StaffRunId }))
    .parse(
      runs.length === 0
        ? []
        : await tx.query(
            `select run_id as "runId", tool, path, ok, ${iso("created_at")} as "createdAt" from staff_messages
             where user_id = $1 and run_id = any($2::uuid[]) and role = 'tool' order by run_id, seq`,
            [userId, runs.map(({ id }) => id)],
          ),
    );
  return StaffView.parse({
    works: works.map((work) =>
      workView(
        work,
        files.filter(({ workId }) => workId === work.id),
      ),
    ),
    runs: runs.map((run) =>
      runView(
        run,
        steps.filter(({ runId }) => runId === run.id),
      ),
    ),
  });
}
