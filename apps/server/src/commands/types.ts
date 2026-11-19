import type {
  Command,
  CommandErrorCode,
  CommandId,
  CommandResult,
  CommandType,
  Event,
  HomeId,
  IsoTime,
  UserId,
  WorldView,
} from "@aurora/contracts";
import type { Queryable } from "../db/types.ts";

export interface CommandContext {
  tx: Queryable;
  userId: UserId;
  at: IsoTime;
  commandId: CommandId;
  view: WorldView;
  emit(event: Event, homeId?: HomeId): Promise<void>;
}

type Handler<K extends CommandType> = (
  command: Extract<Command, { type: K }>,
  context: CommandContext,
) => Promise<CommandResult>;
export type CommandHandler = (command: Command, context: CommandContext) => Promise<CommandResult>;

export function commandHandler<K extends CommandType>(type: K, handler: Handler<K>): CommandHandler {
  function matches(command: Command): command is Extract<Command, { type: K }> {
    return command.type === type;
  }
  return async (command, context) => (matches(command) ? handler(command, context) : failure("invalid"));
}

const messages: Partial<Record<CommandErrorCode, string>> = {
  invalid: "要求が正しくありません。",
  not_found: "見つかりません。",
  not_accepted: "利用条件への同意を済ませてください。",
};

export function failure(code: CommandErrorCode): CommandResult {
  return { ok: false, code, message: messages[code] ?? "いまはこの操作を行えません。" };
}
