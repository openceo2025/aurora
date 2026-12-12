import { CommandEnvelope, CommandId, type Command, type CommandResult } from "@aurora/contracts";
import { newId } from "./id.ts";
import { HttpFailure, type GameTransport } from "./transport.ts";

/** 手動でやり直すときも、同じ命令オブジェクトの send を使う。 */
export function prepareCommand(
  transport: Pick<GameTransport, "command">,
  input: Command,
  options: { id?: () => string; wait?: (ms: number) => Promise<void> } = {},
) {
  const id = options.id ?? newId;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const request = CommandEnvelope.parse({ commandId: CommandId.parse(id()), command: input });
  return {
    commandId: request.commandId,
    async send(): Promise<CommandResult> {
      for (const delay of [0, 250, 750]) {
        if (delay > 0) await wait(delay);
        try {
          return await transport.command(request);
        } catch (error) {
          if ((error instanceof HttpFailure && !error.retryable) || delay === 750) throw error;
        }
      }
      throw new Error("命令を送れませんでした。");
    },
  };
}
