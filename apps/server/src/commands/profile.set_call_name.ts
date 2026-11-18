import { commandHandler, failure } from "./types.ts";

export const setCallName = commandHandler("profile.set_call_name", async ({ callName, agentId }, context) => {
  const name = callName.trim();
  if (!name) return failure("invalid");
  const home = agentId && context.view.homes.find(({ agents }) => agents.some(({ id }) => id === agentId));
  if (agentId && !home) return failure("not_found");

  if (!agentId) {
    await context.tx.query("delete from profile_call_names where user_id = $1 and agent_key <> ''", [context.userId]);
  }
  await context.tx.query(
    `insert into profile_call_names (user_id, agent_key, call_name) values ($1, $2, $3)
      on conflict (user_id, agent_key) do update set call_name = excluded.call_name`,
    [context.userId, agentId ?? "", name],
  );
  await context.emit({ type: "notice", level: "info", text: "呼び方を変えました。" }, home ? home.id : undefined);
  return { ok: true, data: { callName: name, ...(agentId && { agentId }) } };
});
