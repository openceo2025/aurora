import type { CommandResult, EventEnvelope, WorldView } from "@aurora/contracts";
import type { Delta, GameTransport } from "./transport.ts";

type Cue = { atMs: number } & ({ event: EventEnvelope } | { delta: Delta });

export function createFakeStream(
  snapshot: WorldView,
  scenario: readonly Cue[],
  command: GameTransport["command"] = async (): Promise<CommandResult> => ({ ok: true }),
): GameTransport {
  return {
    async view(signal) {
      signal.throwIfAborted();
      return structuredClone(snapshot);
    },
    connect(after, callbacks) {
      const timers = [setTimeout(callbacks.open, 0)];
      for (const cue of scenario) {
        if ("event" in cue && cue.event.seq <= after) continue;
        timers.push(
          setTimeout(() => {
            if ("event" in cue) callbacks.event(structuredClone(cue.event));
            else callbacks.delta(structuredClone(cue.delta));
          }, cue.atMs),
        );
      }
      return () => timers.forEach(clearTimeout);
    },
    command,
  };
}
