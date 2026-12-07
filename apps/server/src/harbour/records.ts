import { HarbourView, HarbourWorkView, IsoTime, type HarbourWorkId, type UserId } from "@aurora/contracts";
import type { Queryable } from "../db/types.ts";
import { readConsults } from "./consult-records.ts";

const iso = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const columns = `id, company_id as "companyId", kind, brief, state, title, body,
  ${iso("requested_at")} as "requestedAt", ${iso("drafted_at")} as "draftedAt", ${iso("released_at")} as "releasedAt"`;

const missing = IsoTime.nullable().transform((value) => value ?? undefined);
const Row = HarbourWorkView.extend({ draftedAt: missing, releasedAt: missing });

function toView(row: unknown): HarbourWorkView {
  return HarbourWorkView.parse(Row.parse(row));
}

/** 本人の作品を1つ読む。lock で行を押さえる（同じ作品を同時に変えない）。 */
export async function workFor(tx: Queryable, userId: UserId, id: HarbourWorkId, lock = false) {
  const [row] = await tx.query(
    `select ${columns} from harbour_works where user_id = $1 and id = $2 ${lock ? "for update" : ""}`,
    [userId, id],
  );
  return row === undefined ? undefined : toView(row);
}

/** 写しに入れる、本人の作品（新しい順に50まで）と相談（新しい順に20まで）。 */
export async function readHarbour(tx: Queryable, userId: UserId, crisisText: string): Promise<HarbourView> {
  const rows = await tx.query(
    `select ${columns} from harbour_works where user_id = $1 order by requested_at desc, id desc limit 50`,
    [userId],
  );
  return HarbourView.parse({ works: rows.map(toView), consults: await readConsults(tx, userId, crisisText) });
}
