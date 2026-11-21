import { AgentView, HomeId, HomeView, type UserId } from "@aurora/contracts";
import type { Queryable } from "../db/types.ts";
import { readProjectViews } from "../projects/records.ts";

export async function readHomes(tx: Queryable, userId: UserId) {
  const rows = await tx.query<{ id: string; front: string; leadAgentId: string; active: boolean }>(
    'select id, front, lead_agent_id as "leadAgentId", active from homes where user_id = $1 order by front',
    [userId],
  );
  const homes = [];
  for (const row of rows) {
    const id = HomeId.parse(row.id);
    const agents = (
      await tx.query<{ view: unknown }>("select view from agents where home_id = $1 order by id", [id])
    ).map(({ view }) => AgentView.parse(view));
    homes.push(
      HomeView.parse({
        id,
        front: row.front,
        leadAgentId: row.leadAgentId,
        agents,
        ...(await readProjectViews(tx, userId, id)),
        primitives: [],
        recipes: [],
        items: [],
        milestones: [],
        dailyAuto: false,
      }),
    );
  }
  return { homes, activeHomeId: rows.find(({ active }) => active)?.id };
}
