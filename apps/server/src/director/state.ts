import { AgentId, IsoTime, Outfit, SpriteId, UserId, WorkId, type Event, type HomeId } from "@aurora/contracts";
import { z } from "zod";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";

const count = z.number().int().nonnegative();
const stateShape = z.object({
  visit: z
    .object({
      id: z.string().min(1),
      lastActivityAt: IsoTime,
      spoken: count,
      lateNightSaid: z.boolean(),
      closingSaid: z.boolean(),
      startedSteps: z.array(z.string()),
      newFaces: count,
      crisis: z.boolean(),
      bondTen: z.boolean().default(false),
      teaseCount: count,
      chatStreak: count,
      outfit: z.object({ sceneKey: z.string(), outfit: Outfit, lines: count, maxLines: count.optional() }).optional(),
    })
    .optional(),
  beatDay: z.string().optional(),
  history: z.record(z.string(), z.object({ lastAt: IsoTime, count })),
  bond: z.object({
    points: count,
    day: z.string().optional(),
    earned: z.record(z.string(), count),
    viewed: z.array(WorkId),
  }),
  seen: z.array(SpriteId),
  recent: z.array(SpriteId).max(2),
  crises: count,
});
export type DirectorState = z.infer<typeof stateShape>;
export type DirectorVisit = NonNullable<DirectorState["visit"]>;

export const emptyState = (): DirectorState => ({
  bond: { points: 0, earned: {}, viewed: [] },
  history: {},
  seen: [],
  recent: [],
  crises: 0,
});

export function activeVisit(state: DirectorState, id: string, at: IsoTime, activity: boolean): DirectorVisit {
  const old = state.visit;
  if (old?.id === id && Date.parse(at) - Date.parse(old.lastActivityAt) < 600_000) {
    return { ...old, lastActivityAt: activity ? at : old.lastActivityAt };
  }
  return {
    id,
    lastActivityAt: at,
    spoken: 0,
    lateNightSaid: false,
    closingSaid: false,
    startedSteps: [],
    newFaces: 0,
    crisis: false,
    bondTen: false,
    teaseCount: 0,
    chatStreak: 0,
  };
}

export interface Subject {
  userId: UserId;
  agentId: AgentId;
  cueId: string;
}

export function createDirectorStore(db: Db) {
  async function load(input: Subject) {
    const [row] = await db.query<{ revision: number; state: unknown; seen: boolean }>(
      `select coalesce(s.revision,0)::bigint as revision, s.state,
        exists(select from director_receipts where user_id = $1 and agent_id = $2 and cue_id = $3) as seen
        from (select 1) seed left join director_states s on s.user_id = $1 and s.agent_id = $2`,
      [input.userId, input.agentId, input.cueId],
    );
    if (!row) throw new Error("ふるまいの状態を読むことができません。");
    return {
      revision: row.revision,
      state: row.state ? stateShape.parse(row.state) : emptyState(),
      duplicate: row.seen,
    };
  }
  async function save(
    subject: Subject,
    revision: number,
    state: DirectorState,
    events: readonly Event[],
    at: IsoTime,
    home: HomeId,
    beforeEvents: () => void,
  ) {
    return db.transaction(async (tx) => {
      await tx.exec("set transaction isolation level read committed");
      await tx.query("select pg_advisory_xact_lock(3026, hashtext($1::text))", [
        subject.userId + ":" + subject.agentId,
      ]);
      const [receipt] = await tx.query(
        "select 1 from director_receipts where user_id = $1 and agent_id = $2 and cue_id = $3",
        [subject.userId, subject.agentId, subject.cueId],
      );
      if (receipt) return "duplicate" as const;
      const [current] = await tx.query<{ revision: number }>(
        "select revision from director_states where user_id = $1 and agent_id = $2",
        [subject.userId, subject.agentId],
      );
      if ((current?.revision ?? 0) !== revision) return "busy" as const;
      await tx.query(
        `insert into director_states (user_id,agent_id,revision,state) values ($1,$2,$3,$4)
          on conflict (user_id,agent_id) do update set revision = excluded.revision, state = excluded.state`,
        [subject.userId, subject.agentId, revision + 1, JSON.stringify(stateShape.parse(state))],
      );
      await tx.query("insert into director_receipts (user_id,agent_id,cue_id) values ($1,$2,$3)", [
        subject.userId,
        subject.agentId,
        subject.cueId,
      ]);
      // 検査済みの差分を先に出し、同じ接続で確定した出来事を追記する。
      beforeEvents();
      for (const event of events) await appendEvent(tx, subject.userId, at, event, home);
      return "applied" as const;
    });
  }
  return { load, save };
}
export type DirectorStore = ReturnType<typeof createDirectorStore>;
