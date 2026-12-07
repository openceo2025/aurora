import {
  HarbourCompanyId,
  HarbourConsultId,
  HarbourConsultState,
  HarbourConsultView,
  HarbourObject,
  HarbourPlan,
  HarbourQuestion,
  HarbourTurnId,
  HarbourWorkId,
  IsoTime,
  type UserId,
} from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";

const iso = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const missing = <T extends z.ZodType>(schema: T) => schema.nullable().transform((value) => value ?? undefined);

/**
 * - waiting：社員の返事を待つ。
 * - answered：返事まで済んだ。
 * - blocked・failed・crisis：止めた発言。文は消してある。
 */
export const TurnState = z.enum(["waiting", "answered", "blocked", "failed", "crisis"]);
export type TurnState = z.infer<typeof TurnState>;

const TurnRow = z.object({
  consultId: HarbourConsultId,
  id: HarbourTurnId,
  seq: z.number().int().positive(),
  state: TurnState,
  say: z.string(),
  reply: z.string(),
  question: missing(HarbourQuestion),
  plan: missing(HarbourPlan),
  suggest: missing(HarbourObject),
  saidAt: IsoTime,
  repliedAt: missing(IsoTime),
});
export type TurnRecord = z.infer<typeof TurnRow>;

const ConsultRow = z.object({
  id: HarbourConsultId,
  companyId: HarbourCompanyId,
  state: HarbourConsultState,
  notice: missing(z.enum(["blocked", "failed"])),
  workId: missing(HarbourWorkId),
  crises: z.number().int().nonnegative(),
  startedAt: IsoTime,
  updatedAt: IsoTime,
});
export type ConsultRecord = z.infer<typeof ConsultRow> & { turns: TurnRecord[] };

const consultColumns = `id, company_id as "companyId", state, notice, work_id as "workId", crises,
  ${iso("started_at")} as "startedAt", ${iso("updated_at")} as "updatedAt"`;
const turnColumns = `consult_id as "consultId", id, seq, state, say, reply, question, plan, suggest,
  ${iso("said_at")} as "saidAt", ${iso("replied_at")} as "repliedAt"`;

async function turnsFor(tx: Queryable, userId: UserId, consultIds: readonly string[]) {
  if (!consultIds.length) return [];
  const rows = await tx.query(
    `select ${turnColumns} from harbour_consult_turns
     where user_id = $1 and consult_id = any($2::uuid[]) order by consult_id, seq`,
    [userId, consultIds],
  );
  return z.array(TurnRow).parse(rows);
}

/** 本人の相談を1つ、発言と一緒に読む。lock で相談の行を押さえる（同じ相談を同時に変えない）。 */
export async function consultFor(
  tx: Queryable,
  userId: UserId,
  id: HarbourConsultId,
  lock = false,
): Promise<ConsultRecord | undefined> {
  const [row] = await tx.query(
    `select ${consultColumns} from harbour_consults where user_id = $1 and id = $2 ${lock ? "for update" : ""}`,
    [userId, id],
  );
  if (row === undefined) return undefined;
  const consult = ConsultRow.parse(row);
  return { ...consult, turns: await turnsFor(tx, userId, [consult.id]) };
}

/** 返事まで済んだ発言。古い順。 */
export function answeredTurns(consult: ConsultRecord) {
  return consult.turns.filter((turn) => turn.state === "answered");
}

/** 最後に出した企画。 */
export function latestPlan(consult: ConsultRecord) {
  return answeredTurns(consult).findLast((turn) => turn.plan !== undefined)?.plan;
}

/**
 * 写しの形にする。返事まで済んだ発言だけを入れる（返事を待つ発言は、まだ審査を通っていない）。
 * 危機の定型文は、危機で止めた相談にだけ付ける。
 */
export function consultView(consult: ConsultRecord, crisisText: string): HarbourConsultView {
  return HarbourConsultView.parse({
    id: consult.id,
    companyId: consult.companyId,
    state: consult.state,
    exchanges: answeredTurns(consult).map(({ id, say, reply, question, plan, suggest, saidAt, repliedAt }) => ({
      id,
      say,
      reply,
      question,
      plan,
      suggest,
      saidAt,
      repliedAt,
    })),
    notice: consult.notice,
    crisisText: consult.state === "crisis" ? crisisText : undefined,
    workId: consult.workId,
    startedAt: consult.startedAt,
    updatedAt: consult.updatedAt,
  });
}

/** 写しに入れる、本人の相談。新しい順に20まで。 */
export async function readConsults(tx: Queryable, userId: UserId, crisisText: string) {
  const rows = z
    .array(ConsultRow)
    .parse(
      await tx.query(
        `select ${consultColumns} from harbour_consults where user_id = $1 order by updated_at desc, id desc limit 20`,
        [userId],
      ),
    );
  const turns = await turnsFor(
    tx,
    userId,
    rows.map(({ id }) => id),
  );
  return rows.map((consult) =>
    consultView({ ...consult, turns: turns.filter((turn) => turn.consultId === consult.id) }, crisisText),
  );
}
