import { AgentId, LineId, type UserId } from "@aurora/contracts";
import { z } from "zod";

const Delta = z.object({ agentId: AgentId, lineId: LineId, text: z.string().min(1).max(2048) });
export type Delta = z.infer<typeof Delta>;

export function createDeltaHub() {
  const listeners = new Map<UserId, Set<(delta: Delta) => void>>();
  return {
    publish(userId: UserId, delta: Delta) {
      const value = Delta.parse(delta);
      for (const listener of listeners.get(userId) ?? []) listener(value);
    },
    subscribe(userId: UserId, listener: (delta: Delta) => void) {
      let group = listeners.get(userId);
      if (!group) {
        group = new Set();
        listeners.set(userId, group);
      }
      group.add(listener);
      return () => {
        group.delete(listener);
        if (group.size === 0 && listeners.get(userId) === group) listeners.delete(userId);
      };
    },
  };
}
export type DeltaHub = ReturnType<typeof createDeltaHub>;
