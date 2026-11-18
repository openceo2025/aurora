import { randomUUID } from "node:crypto";
import { EventEnvelope, type Event, type HomeId, type IsoTime, type UserId } from "@aurora/contracts";
import type { Queryable } from "../db/types.ts";

/** 利用者の状態を更新したトランザクションの中で呼ぶ。 */
export async function appendEvent(tx: Queryable, userId: UserId, at: IsoTime, event: Event, homeId?: HomeId) {
  const [row] = await tx.query<{ seq: number }>(
    `insert into event_heads (user_id, last_seq) values ($1, 1)
      on conflict (user_id) do update set last_seq = event_heads.last_seq + 1 returning last_seq as seq`,
    [userId],
  );
  const envelope = EventEnvelope.parse({ id: randomUUID(), seq: row?.seq, v: 1, at, homeId, event });
  await tx.query("insert into events (user_id, seq, id, envelope) values ($1, $2, $3, $4)", [
    userId,
    envelope.seq,
    envelope.id,
    JSON.stringify(envelope),
  ]);
  return envelope;
}

export async function lastSeq(tx: Queryable, userId: UserId): Promise<number> {
  const [row] = await tx.query<{ seq: number }>("select last_seq as seq from event_heads where user_id = $1", [userId]);
  return row?.seq ?? 0;
}

export function readEvents(tx: Queryable, userId: UserId, after: number) {
  return tx.query<{ seq: number; envelope: unknown }>(
    "select seq, envelope from events where user_id = $1 and seq > $2 order by seq limit 100",
    [userId, after],
  );
}
