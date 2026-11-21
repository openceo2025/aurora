import { createHash } from "node:crypto";
import { CommandResult, type CommandEnvelope, type CommandType, type UserId } from "@aurora/contracts";
import { readGameView, type ReadProjection } from "../api/view.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { homeCommands } from "../homes/commands.ts";
import { setCallName } from "./profile.set_call_name.ts";
import { failure, type CommandHandler } from "./types.ts";

export type CommandRegistry = Partial<Record<CommandType, CommandHandler>>;
const builtIn: CommandRegistry = { "profile.set_call_name": setCallName, ...homeCommands };

export function dispatchCommand(
  db: Db,
  userId: UserId,
  input: CommandEnvelope,
  now: () => Date,
  projection?: ReadProjection,
  commands?: CommandRegistry,
) {
  return db.transaction(async (tx) => {
    await tx.exec("set transaction isolation level read committed");
    await tx.query("select pg_advisory_xact_lock(3005, hashtext($1::text))", [userId]);
    const at = now().toISOString();
    const view = await readGameView(tx, userId, at, projection);
    if (!view.profile.accepted && input.command.type !== "profile.accept") return failure("not_accepted");
    const requestHash = createHash("sha256").update(JSON.stringify(input.command)).digest("hex");
    const [prior] = await tx.query<{ result: unknown; requestHash: string }>(
      'select result, request_hash as "requestHash" from command_results where user_id = $1 and command_id = $2',
      [userId, input.commandId],
    );
    if (prior) return prior.requestHash === requestHash ? CommandResult.parse(prior.result) : failure("invalid");

    const handler = commands?.[input.command.type] ?? builtIn[input.command.type];
    if (!handler) return failure("invalid");
    const result = CommandResult.parse(
      await handler(input.command, {
        tx,
        userId,
        at,
        view,
        commandId: input.commandId,
        async emit(event, homeId) {
          await appendEvent(tx, userId, at, event, homeId);
        },
      }),
    );
    await tx.query("insert into command_results (user_id, command_id, request_hash, result) values ($1, $2, $3, $4)", [
      userId,
      input.commandId,
      requestHash,
      JSON.stringify(result),
    ]);
    return result;
  });
}
