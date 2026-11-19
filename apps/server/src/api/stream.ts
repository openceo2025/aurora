import { once } from "node:events";
import type { FastifyReply } from "fastify";
import { setTimeout } from "node:timers/promises";
import type { UserId } from "@aurora/contracts";
import type { Db } from "../db/types.ts";
import type { DeltaHub } from "../events/delta.ts";
import { readEvents } from "../events/store.ts";

export async function streamEvents(
  response: FastifyReply["raw"],
  db: Db,
  userId: UserId,
  from: number,
  signal: AbortSignal,
  delta: DeltaHub,
  pollMs: number,
  authorize?: () => Promise<boolean>,
) {
  let cursor = from;
  let heartbeatAt = Date.now() + 15_000;
  const unsub = delta.subscribe(userId, (value) => {
    if (!signal.aborted && !response.destroyed && !response.writableNeedDrain) {
      response.write(`event: delta\ndata: ${JSON.stringify(value)}\n\n`);
    }
  });
  try {
    while (!signal.aborted) {
      if (authorize && !(await authorize())) return;
      const events = await readEvents(db, userId, cursor);
      for (const event of events) {
        if (signal.aborted) return;
        if (!response.write(`id: ${event.seq}\ndata: ${JSON.stringify(event.envelope)}\n\n`)) {
          await once(response, "drain", { signal });
        }
        cursor = event.seq;
      }
      if (Date.now() >= heartbeatAt) {
        if (!response.write(": keep-alive\n\n")) await once(response, "drain", { signal });
        heartbeatAt = Date.now() + 15_000;
      }
      if (events.length < 100) {
        await setTimeout(pollMs, undefined, { signal });
      }
    }
  } finally {
    unsub();
  }
}
