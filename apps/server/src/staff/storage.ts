import { StaffKept, type StaffKeptSave, type StaffWorkId, type UserId } from "@aurora/contracts";
import type { Queryable } from "../db/types.ts";

// アプリに書いたこと（T-119）。作品のコードが localStorage に入れたものを、作品ごと、本人ごとに残す。
// 社員（AI）には渡さない。

/** 残っているもの。なければ空。 */
export async function readKept(tx: Queryable, userId: UserId, workId: StaffWorkId): Promise<StaffKept> {
  const [row] = await tx.query<{ entries: string }>(
    "select entries from staff_storage where user_id = $1 and work_id = $2",
    [userId, workId],
  );
  return row ? StaffKept.parse(JSON.parse(row.entries)) : [];
}

/** 全部を入れ替える。本人の作品でなければ false。同じ画面からの古い中身は、受けたことにして捨てる。 */
export async function writeKept(
  tx: Queryable,
  userId: UserId,
  workId: StaffWorkId,
  { opening, seq, entries }: StaffKeptSave,
  at: string,
) {
  if (!(await ownsWork(tx, userId, workId))) return false;
  await tx.query(
    `insert into staff_storage as kept (user_id, work_id, entries, opening, seq, updated_at)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (user_id, work_id) do update
       set entries = excluded.entries, opening = excluded.opening, seq = excluded.seq, updated_at = excluded.updated_at
       where kept.opening <> excluded.opening or kept.seq < excluded.seq`,
    [userId, workId, JSON.stringify(entries), opening, seq, at],
  );
  return true;
}

/** 全部を消す。本人の作品でなければ false。 */
export async function eraseKept(tx: Queryable, userId: UserId, workId: StaffWorkId) {
  if (!(await ownsWork(tx, userId, workId))) return false;
  await tx.query("delete from staff_storage where user_id = $1 and work_id = $2", [userId, workId]);
  return true;
}

async function ownsWork(tx: Queryable, userId: UserId, workId: StaffWorkId) {
  const rows = await tx.query("select id from staff_works where user_id = $1 and id = $2", [userId, workId]);
  return rows.length > 0;
}
