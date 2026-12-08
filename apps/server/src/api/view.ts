import { PlanId, WorldView, type IsoTime, type UserId } from "@aurora/contracts";
import { projectEnergy } from "@aurora/core";
import type { Db, Queryable } from "../db/types.ts";
import { lastSeq } from "../events/store.ts";
import { readHomes } from "../homes/records.ts";
import { energyHistory, readCoins } from "../ledger/records.ts";

type Projection = Partial<Pick<WorldView, "profile" | "wallet" | "homes" | "activeHomeId" | "harbour" | "staff">>;
export type ReadProjection = (tx: Queryable, userId: UserId, at: IsoTime) => Promise<Projection>;

export async function readGameView(tx: Queryable, userId: UserId, at: IsoTime, project?: ReadProjection) {
  const selected = (await project?.(tx, userId, at)) ?? {};
  const homes = selected.homes === undefined ? await readHomes(tx, userId) : selected;
  const callNames = new Map(
    (
      await tx.query<{ key: string; name: string }>(
        "select agent_key as key, call_name as name from profile_call_names where user_id = $1",
        [userId],
      )
    ).map(({ key, name }) => [key, name]),
  );

  return WorldView.parse({
    v: 1,
    lastSeq: await lastSeq(tx, userId),
    serverTime: at,
    profile: selected.profile ?? { userId, accepted: false, displayName: "", monthlySpendCapYen: 0 },
    wallet: selected.wallet ?? {
      milliEnergy: projectEnergy((await energyHistory(tx, userId)).map(({ entry }) => entry)).balance(at),
      coins: await readCoins(tx, userId),
      planId: PlanId.parse("free"),
      talksLeftToday: 0,
      voicedLinesLeftToday: 0,
    },
    activeHomeId: selected.activeHomeId ?? homes.activeHomeId,
    harbour: selected.harbour,
    staff: selected.staff,
    homes: (homes.homes ?? []).map((home) => ({
      ...home,
      agents: home.agents.map((agent) => ({
        ...agent,
        callName: callNames.get(agent.id) ?? callNames.get("") ?? agent.callName,
      })),
    })),
  });
}

export async function readSnapshot(db: Db, userId: UserId, now: () => Date, project?: ReadProjection) {
  return db.transaction(async (tx) => {
    await tx.exec("set transaction isolation level repeatable read read only");
    return readGameView(tx, userId, now().toISOString(), project);
  });
}
