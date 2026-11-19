import { EventEnvelope, WorldView } from "@aurora/contracts";
import { z } from "zod";
import { applyEvent, needsSnapshot } from "./reduce.ts";
import { Delta, type GameTransport } from "./transport.ts";

const Header = EventEnvelope.omit({ event: true }).extend({ v: z.number().int().positive(), event: z.unknown() });
type Connection = "idle" | "loading" | "connecting" | "live" | "reconnecting";
type State = { view?: WorldView; connection: Connection };

export function createWorldStore(transport: GameTransport) {
  let state: State = { connection: "idle" };
  const subscribers = new Set<() => void>();
  const events = new Set<(event: EventEnvelope) => void>();
  const deltas = new Set<(event: Delta) => void>();
  const seen = new Set<string>();
  let run = 0;
  let socket = 0;
  let controller: AbortController | undefined;
  let close: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let delay = 250;

  function update(next: State) {
    state = next;
    for (const callback of subscribers) callback();
  }

  function disconnect() {
    socket++;
    close?.();
    close = undefined;
  }

  function retry(action: () => void) {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      action();
    }, delay);
    delay = Math.min(delay * 2, 8000);
  }

  function listen(id: number, view: WorldView) {
    const active = ++socket;
    let opened = false;
    const current = () => run === id && socket === active;
    const reconnect = () => {
      if (!current()) return;
      disconnect();
      const latest = state.view;
      update({ view: latest, connection: "reconnecting" });
      retry(() => {
        if (run !== id) return;
        if (opened && latest) listen(id, latest);
        else void reload(id);
      });
    };

    try {
      update({ view, connection: state.connection === "reconnecting" ? "reconnecting" : "connecting" });
      const dispose = transport.connect(view.lastSeq, {
        open() {
          if (!current()) return;
          opened = true;
          delay = 250;
          update({ ...state, connection: "live" });
        },
        event(value) {
          const previous = state.view;
          if (!current() || !previous) return;
          const header = Header.safeParse(value);
          if (!header.success) {
            void reload(id);
            return;
          }
          const { seq, at, id: eventId } = header.data;
          if (seq <= previous.lastSeq) return;
          if (seq !== previous.lastSeq + 1) {
            void reload(id);
            return;
          }
          const parsed = EventEnvelope.safeParse(value);
          if (seen.has(eventId) || !parsed.success) {
            update({ ...state, view: { ...previous, lastSeq: seq, serverTime: at } });
            return;
          }
          seen.add(eventId);
          if (seen.size > 512) {
            const oldest = seen.values().next().value;
            if (oldest) seen.delete(oldest);
          }
          update({ ...state, view: applyEvent(previous, parsed.data) });
          for (const callback of events) callback(parsed.data);
          if (needsSnapshot(parsed.data)) void reload(id);
        },
        delta(value) {
          if (!current()) return;
          const parsed = Delta.safeParse(value);
          if (parsed.success) for (const callback of deltas) callback(parsed.data);
        },
        disconnect: reconnect,
      });
      if (current()) close = dispose;
      else dispose();
    } catch {
      reconnect();
    }
  }

  async function reload(id: number) {
    if (run !== id) return;
    disconnect();
    controller?.abort();
    const abort = new AbortController();
    controller = abort;
    update({ view: state.view, connection: state.view ? "reconnecting" : "loading" });
    try {
      const view = WorldView.parse(await transport.view(abort.signal));
      if (run !== id || abort.signal.aborted) return;
      listen(id, view);
    } catch {
      if (run !== id || abort.signal.aborted) return;
      update({ ...state, connection: "reconnecting" });
      retry(() => {
        void reload(id);
      });
    }
  }

  function stop() {
    run++;
    disconnect();
    controller?.abort();
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    delay = 250;
    seen.clear();
    update({ connection: "idle" });
  }
  return {
    getSnapshot: () => state,
    subscribe(callback: () => void) {
      subscribers.add(callback);
      return () => {
        subscribers.delete(callback);
      };
    },
    onEvent(callback: (event: EventEnvelope) => void) {
      events.add(callback);
      return () => {
        events.delete(callback);
      };
    },
    onDelta(callback: (event: Delta) => void) {
      deltas.add(callback);
      return () => {
        deltas.delete(callback);
      };
    },
    start() {
      stop();
      void reload(run);
    },
    stop,
  };
}
