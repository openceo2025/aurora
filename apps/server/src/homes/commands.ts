import { randomUUID } from "node:crypto";
import { AgentView, HomeId, LaunchLookId, LookId, PersonalityId, type Field } from "@aurora/contracts";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";

async function activate(context: CommandContext, homeId: HomeId) {
  await context.tx.query("update homes set active = false where user_id = $1 and active", [context.userId]);
  await context.tx.query("update homes set active = true where user_id = $1 and id = $2", [context.userId, homeId]);
}

const personalityChoices = {
  oshi: ["straight", "languid", "curious", "gentle", "proud", "playful", "shy", "cool"],
  ceo: ["orderly", "numbers", "cheerful", "veteran"],
};

export async function addAgent(context: CommandContext, homeId: HomeId, agent: AgentView, field?: Field) {
  await context.tx.query("insert into agents (id, home_id, look_id, view, field) values ($1,$2,$3,$4,$5)", [
    agent.id,
    homeId,
    agent.look.id,
    JSON.stringify(agent),
    field ?? null,
  ]);
}

export function newAgent({
  role,
  name,
  look,
  personality,
  voiceId,
  relationId,
}: Pick<AgentView, "role" | "name" | "look" | "personality" | "voiceId" | "relationId">) {
  return AgentView.parse({
    id: randomUUID(),
    role,
    name,
    look,
    personality,
    voiceId,
    relationId,
    callName: "あなた",
    agencyId: "house",
    activity: "idle",
    emotion: "neutral",
    intensity: 1,
    skills: [],
    gallery: [],
  });
}

export const homeCommands = {
  "home.create": commandHandler("home.create", async ({ front, build }, context) => {
    if (
      build.look.kind !== "catalogue" ||
      !LaunchLookId.safeParse(build.look.id).success ||
      build.personality.kind !== "catalogue" ||
      !personalityChoices[front].includes(build.personality.id) ||
      (front === "ceo" && (build.relationId || build.field))
    ) {
      return failure("invalid");
    }
    const [prior] = await context.tx.query("select id from homes where user_id = $1 and front = $2", [
      context.userId,
      front,
    ]);
    if (prior) return failure("locked");
    const id = HomeId.parse(randomUUID());
    const agent = newAgent({ ...build, look: build.look, role: front === "oshi" ? "oshi" : "secretary" });
    await context.tx.query("insert into homes (id,user_id,front,lead_agent_id) values ($1,$2,$3,$4)", [
      id,
      context.userId,
      front,
      agent.id,
    ]);
    await addAgent(context, id, agent, build.field);
    await activate(context, id);
    await context.emit({ type: "home.changed" }, id);
    return { ok: true, data: { homeId: id } };
  }),
  "home.activate": commandHandler("home.activate", async ({ homeId }, context) => {
    const [home] = await context.tx.query<{ active: boolean }>(
      "select active from homes where id = $1 and user_id = $2",
      [homeId, context.userId],
    );
    if (!home) return failure("not_found");
    if (!home.active) {
      await activate(context, homeId);
      await context.emit({ type: "home.changed" }, homeId);
    }
    return { ok: true };
  }),
  "home.change_secretary": commandHandler("home.change_secretary", async ({ homeId, lookId }, context) => {
    const [home] = await context.tx.query<{ lead: string }>(
      "select lead_agent_id as lead from homes where id = $1 and user_id = $2 and front = 'ceo'",
      [homeId, context.userId],
    );
    if (!home) return failure("not_found");
    const [former] = await context.tx.query<{ id: string }>(
      "select id from agents where home_id = $1 and look_id = $2 and view ->> 'role' = 'secretary'",
      [homeId, lookId],
    );
    let agentId = former?.id;
    if (agentId === home.lead) return { ok: true, data: { agentId } };
    if (!agentId) {
      const agent = newAgent({
        role: "secretary",
        name: lookId.toUpperCase(),
        look: { kind: "catalogue", id: LookId.parse(lookId) },
        personality: { kind: "catalogue", id: PersonalityId.parse("orderly") },
      });
      await addAgent(context, homeId, agent);
      agentId = agent.id;
    }
    await context.tx.query("update homes set lead_agent_id = $2 where id = $1", [homeId, agentId]);
    await context.emit({ type: "home.changed" }, homeId);
    return { ok: true, data: { agentId } };
  }),
};
