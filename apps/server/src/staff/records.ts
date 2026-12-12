import {
  HarbourCompanyId,
  IsoTime,
  StaffAnswerBy,
  StaffFileView,
  StaffRunId,
  StaffRunState,
  StaffRunView,
  StaffStopReason,
  StaffTool,
  StaffView,
  StaffWorkId,
  StaffWorkView,
  type StaffLogEntry,
  type UserId,
} from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";
import { ToolCall } from "../gateway/requests.ts";
import { StaffPersona } from "./persona.ts";

const iso = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

const runColumns = `id, work_id as "workId", company_id as "companyId", state, ask, reply,
  stop_reason as "stopReason", failure, persona, started_calls as "startedCalls", ${iso("started_at")} as "startedAt",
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
  /** 出した呼び出しの数（T-099）。口を挟んだ言葉は、この数＋1回目の呼び出しで渡す。 */
  startedCalls: z.number().int().nonnegative(),
  startedAt: IsoTime,
  updatedAt: IsoTime,
});
export type RunRow = z.infer<typeof RunRow>;

/** 発言の行。利用者の頼みと口を挟んだ言葉、社員の返事（呼んだ道具つき）、道具の返事。 */
export const MessageRow = z.object({
  seq: z.number().int().positive(),
  role: z.enum(["user", "assistant", "tool"]),
  content: z.string(),
  toolCalls: z.array(ToolCall).nullable(),
  /** 口を挟んだ言葉を渡す呼び出しの番号（T-099）。最初の頼みの発言と、社員・道具の発言は null。 */
  forCall: z.number().int().positive().nullable(),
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
    `select seq, role, content, tool_calls as "toolCalls", for_call as "forCall", reply_to as "replyTo",
       call_index as "callIndex", tool_call_id as "toolCallId", tool, path, ok, ${iso("created_at")} as "createdAt"
     from staff_messages where user_id = $1 and run_id = $2 order by seq`,
    [userId, runId],
  );
  return z.array(MessageRow).parse(rows);
}

/** 使った道具の流れ。机の道具でない名前（モデルの書き間違い、質問の道具）は、画面に出さない。 */
function stepsOf(rows: readonly Pick<MessageRow, "tool" | "path" | "ok" | "createdAt">[]) {
  return rows.flatMap(({ tool, path, ok, createdAt }) => {
    const known = StaffTool.safeParse(tool);
    if (!known.success) return [];
    return [{ tool: known.data, ...(path ? { path } : {}), ok: ok === true, at: createdAt }];
  });
}

/** 考えていることとして写しに入れる字数。 */
const thoughtCharLimit = 200;

/** 写しのやりとりに使う発言（道具の返事の中身は読まない）。 */
export const LogRow = MessageRow.pick({
  seq: true,
  role: true,
  content: true,
  forCall: true,
  tool: true,
  path: true,
  ok: true,
  createdAt: true,
}).extend({ hasCalls: z.boolean() });
export type LogRow = z.infer<typeof LogRow>;

const logColumns = `seq, role,
  case when role = 'tool' then '' else left(content, 1000) end as content,
  tool_calls is not null as "hasCalls", for_call as "forCall", tool, path, ok, ${iso("created_at")} as "createdAt"`;
/** 最初の頼みの発言は、写しの ask に出すので読まない。 */
const logFilter = "(role <> 'user' or for_call is not null)";

/** 社員の質問の行（T-099）。 */
export const QuestionRow = z.object({
  replyTo: z.number().int().positive(),
  callIndex: z.number().int().nonnegative(),
  question: z.string(),
  choices: z.array(z.string()),
  recommended: z.string(),
  askedAt: IsoTime,
  expiresAt: IsoTime,
  answer: z.string().nullable(),
  answeredBy: StaffAnswerBy.nullable(),
  answeredAt: IsoTime.nullable(),
});
export type QuestionRow = z.infer<typeof QuestionRow>;

const questionColumns = `reply_to as "replyTo", call_index as "callIndex", question, choices, recommended,
  ${iso("asked_at")} as "askedAt", ${iso("expires_at")} as "expiresAt", answer, answered_by as "answeredBy",
  ${iso("answered_at")} as "answeredAt"`;

/** 頼みの1つの呼び出しの質問を読む。lock で行を押さえる。 */
export async function questionFor(
  tx: Queryable,
  userId: UserId,
  runId: StaffRunId,
  replyTo: number,
  callIndex: number,
  lock = false,
) {
  const [row] = await tx.query(
    `select ${questionColumns} from staff_questions
     where user_id = $1 and run_id = $2 and reply_to = $3 and call_index = $4 ${lock ? "for update" : ""}`,
    [userId, runId, replyTo, callIndex],
  );
  return row === undefined ? undefined : QuestionRow.parse(row);
}

/** 頼みの、答えを待っている質問。lock で行を押さえる。 */
export async function waitingQuestion(tx: Queryable, userId: UserId, runId: StaffRunId, lock = false) {
  const [row] = await tx.query(
    `select ${questionColumns} from staff_questions where user_id = $1 and run_id = $2 and answer is null
     ${lock ? "for update" : ""}`,
    [userId, runId],
  );
  return row === undefined ? undefined : QuestionRow.parse(row);
}

/** 作ったものを動かして確かめる1回の行（T-103）。 */
export const TrialRow = z.object({
  trial: z.number().int().positive(),
  replyTo: z.number().int().positive(),
  callIndex: z.number().int().nonnegative(),
  path: z.string(),
  version: z.number().int().positive(),
  askedAt: IsoTime,
  expiresAt: IsoTime,
  state: z.enum(["running", "tried", "unseen"]),
  errors: z.number().int().nonnegative(),
});
export type TrialRow = z.infer<typeof TrialRow>;

const trialColumns = `trial, reply_to as "replyTo", call_index as "callIndex", path, version,
  ${iso("asked_at")} as "askedAt", ${iso("expires_at")} as "expiresAt", state, errors`;

/** 頼みの、動かして確かめた回（順に）。社員に返す文は読まない。 */
export async function trialsFor(tx: Queryable, userId: UserId, runId: StaffRunId) {
  const rows = await tx.query(
    `select ${trialColumns} from staff_trials where user_id = $1 and run_id = $2 order by trial`,
    [userId, runId],
  );
  return z.array(TrialRow).parse(rows);
}

/** 頼みの中の出来事を、起きた順に並べる（同じ時刻なら、発言の順）。 */
function logOf(
  run: RunRow,
  rows: readonly LogRow[],
  questions: readonly QuestionRow[],
  trials: readonly TrialRow[],
): StaffLogEntry[] {
  const report = run.state === "done" ? rows.findLast(({ role }) => role === "assistant") : undefined;
  const entries: { order: number; entry: StaffLogEntry }[] = [];
  for (const row of rows) {
    const order = row.seq * 2;
    const at = row.createdAt;
    if (row.role === "assistant") {
      // 終わった頼みの最後の返事は報告（写しの reply）。
      if (row === report && !row.hasCalls) continue;
      const text = Array.from(row.content.trim()).slice(0, thoughtCharLimit).join("");
      if (text) entries.push({ order, entry: { kind: "thought", text, at } });
    } else if (row.role === "user") {
      if (row.forCall === null) continue;
      entries.push({ order, entry: { kind: "said", text: row.content, heard: row.forCall <= run.startedCalls, at } });
    } else {
      const known = StaffTool.safeParse(row.tool);
      if (!known.success) continue;
      entries.push({
        order,
        entry: { kind: "tool", tool: known.data, ...(row.path ? { path: row.path } : {}), ok: row.ok === true, at },
      });
    }
  }
  for (const { question, choices, recommended, askedAt, expiresAt, answer, answeredBy, answeredAt } of questions) {
    // 聞いた時刻に置く。同じ時刻の発言があれば、そのあと。
    entries.push({
      order: Number.MAX_SAFE_INTEGER,
      entry: {
        kind: "question",
        text: question,
        choices,
        recommended,
        expiresAt,
        ...(answer !== null && answeredBy !== null && answeredAt !== null
          ? { answer: { text: answer, by: answeredBy, at: answeredAt } }
          : {}),
        at: askedAt,
      },
    });
  }
  for (const { trial, path, version, state, errors, askedAt } of trials) {
    entries.push({
      order: Number.MAX_SAFE_INTEGER,
      entry: { kind: "trial", trial, path, version, state, errors, at: askedAt },
    });
  }
  return entries
    .map((item, index) => ({ ...item, index }))
    .sort((a, b) => a.entry.at.localeCompare(b.entry.at) || a.order - b.order || a.index - b.index)
    .map(({ entry }) => entry);
}

export function runView(
  run: RunRow,
  steps: readonly Pick<MessageRow, "tool" | "path" | "ok" | "createdAt">[],
  rows: readonly LogRow[] = [],
  questions: readonly QuestionRow[] = [],
  trials: readonly TrialRow[] = [],
) {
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
    log: logOf(run, rows, questions, trials),
    startedAt: run.startedAt,
    updatedAt: run.updatedAt,
  });
}

/** 頼みの写し。出来事に入れる。 */
export async function runViewFor(tx: Queryable, userId: UserId, id: StaffRunId) {
  const run = await runFor(tx, userId, id);
  if (!run) throw new Error("頼みを読み直せませんでした。");
  const rows = z
    .array(LogRow)
    .parse(
      await tx.query(
        `select ${logColumns} from staff_messages where user_id = $1 and run_id = $2 and ${logFilter} order by seq`,
        [userId, id],
      ),
    );
  const questions = z
    .array(QuestionRow)
    .parse(
      await tx.query(`select ${questionColumns} from staff_questions where user_id = $1 and run_id = $2`, [userId, id]),
    );
  return runView(
    run,
    rows.filter(({ role }) => role === "tool"),
    rows,
    questions,
    await trialsFor(tx, userId, id),
  );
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

/** ファイルを、中身つきで読む。version を省くと、最新の版。 */
export async function readFile(
  tx: Queryable,
  userId: UserId,
  workId: StaffWorkId,
  path: string,
  version: number | null = null,
) {
  const [row] = await tx.query(
    `select version, content from staff_files where user_id = $1 and work_id = $2 and path = $3
       and ($4::int is null or version = $4)
     order by version desc limit 1`,
    [userId, workId, path, version],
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
  const ids = runs.map(({ id }) => id);
  const rows = z.array(LogRow.extend({ runId: StaffRunId })).parse(
    ids.length === 0
      ? []
      : await tx.query(
          `select run_id as "runId", ${logColumns} from staff_messages
             where user_id = $1 and run_id = any($2::uuid[]) and ${logFilter} order by run_id, seq`,
          [userId, ids],
        ),
  );
  const questions = z.array(QuestionRow.extend({ runId: StaffRunId })).parse(
    ids.length === 0
      ? []
      : await tx.query(
          `select run_id as "runId", ${questionColumns} from staff_questions
             where user_id = $1 and run_id = any($2::uuid[])`,
          [userId, ids],
        ),
  );
  const trials = z.array(TrialRow.extend({ runId: StaffRunId })).parse(
    ids.length === 0
      ? []
      : await tx.query(
          `select run_id as "runId", ${trialColumns} from staff_trials
             where user_id = $1 and run_id = any($2::uuid[]) order by run_id, trial`,
          [userId, ids],
        ),
  );
  return StaffView.parse({
    works: works.map((work) =>
      workView(
        work,
        files.filter(({ workId }) => workId === work.id),
      ),
    ),
    runs: runs.map((run) => {
      const own = rows.filter(({ runId }) => runId === run.id);
      return runView(
        run,
        own.filter(({ role }) => role === "tool"),
        own,
        questions.filter(({ runId }) => runId === run.id),
        trials.filter(({ runId }) => runId === run.id),
      );
    }),
  });
}
