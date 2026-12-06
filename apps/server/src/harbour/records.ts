import { HarbourBookView, HarbourView, IsoTime, type HarbourBookId, type UserId } from "@aurora/contracts";
import type { Queryable } from "../db/types.ts";

const iso = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const columns = `id, company_id as "companyId", format, brief, state, title, body, answer,
  ${iso("requested_at")} as "requestedAt", ${iso("drafted_at")} as "draftedAt", ${iso("shelved_at")} as "shelvedAt"`;

const missing = IsoTime.nullable().transform((value) => value ?? undefined);
const Row = HarbourBookView.extend({ draftedAt: missing, shelvedAt: missing });

function toView(row: unknown): HarbourBookView {
  return HarbourBookView.parse(Row.parse(row));
}

/** 本人の本を1冊読む。lock で行を押さえる（同じ本を同時に変えない）。 */
export async function bookFor(tx: Queryable, userId: UserId, id: HarbourBookId, lock = false) {
  const [row] = await tx.query(
    `select ${columns} from harbour_books where user_id = $1 and id = $2 ${lock ? "for update" : ""}`,
    [userId, id],
  );
  return row === undefined ? undefined : toView(row);
}

/** 写しに入れる、本人の本。新しい順に50冊まで。 */
export async function readHarbour(tx: Queryable, userId: UserId): Promise<HarbourView> {
  const rows = await tx.query(
    `select ${columns} from harbour_books where user_id = $1 order by requested_at desc, id desc limit 50`,
    [userId],
  );
  return HarbourView.parse({ books: rows.map(toView) });
}
