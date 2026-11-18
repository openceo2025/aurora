import { AgentId, CommandResult, LineId, WorldView, type CommandEnvelope } from "@aurora/contracts";
import { z } from "zod";

export const Delta = z.object({ agentId: AgentId, lineId: LineId, text: z.string().min(1).max(2048) });
export type Delta = z.infer<typeof Delta>;

export interface StreamCallbacks {
  open(): void;
  event(value: unknown): void;
  delta(value: unknown): void;
  disconnect(): void;
}

export interface GameTransport {
  view(signal: AbortSignal): Promise<WorldView>;
  connect(after: number, callbacks: StreamCallbacks): () => void;
  command(request: CommandEnvelope): Promise<CommandResult>;
}

export class HttpFailure extends Error {
  readonly retryable: boolean;
  constructor(status: number) {
    super("サーバーに接続できませんでした。");
    this.retryable = status >= 500 || status === 408 || status === 429;
  }
}

export function createHttpTransport(): GameTransport {
  return {
    async view(signal) {
      const response = await fetch("/api/view", { signal, cache: "no-store" });
      if (!response.ok) throw new HttpFailure(response.status);
      return WorldView.parse(await response.json());
    },
    connect(after, callbacks) {
      const source = new EventSource(`/api/stream?after=${after}`);
      function receive(handler: (value: unknown) => void) {
        return (message: MessageEvent) => {
          try {
            if (typeof message.data === "string") handler(JSON.parse(message.data));
          } catch {
            callbacks.disconnect();
          }
        };
      }
      source.onopen = callbacks.open;
      source.onmessage = receive(callbacks.event);
      source.addEventListener("delta", receive(callbacks.delta));
      source.onerror = callbacks.disconnect;
      return () => source.close();
    },
    async command(request) {
      const response = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });
      if (!response.ok && ![400, 403, 404].includes(response.status)) throw new HttpFailure(response.status);
      return CommandResult.parse(await response.json());
    },
  };
}
