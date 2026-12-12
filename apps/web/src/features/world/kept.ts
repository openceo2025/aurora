import { useSyncExternalStore } from "react";
import type { StaffKept, StaffKeptSave } from "@aurora/contracts";
import { newId } from "../../net/id.ts";

// アプリに書いたことを、サーバーに残す（T-119）。枠から渡された「いまの全部」を、作品ごとに1つずつ送る。
// 開く画面を閉じても、送り終わるまでここが持つ。つながらなければ、つながるまで送り直す。

/**
 * 作品ごとの様子。
 * - saved：送り残しはない。
 * - saving：送っている。
 * - waiting：つながらないので、つながるのを待っている。
 * - refused：サーバーが断った（ない作品、上限を超えた中身）。送り直さない。
 */
export type KeptState = "saved" | "saving" | "waiting" | "refused";

export interface Keeper {
  /** 枠から渡された、いまの全部。 */
  put(workId: string, entries: StaffKept): void;
  /** 書いたことを消す。消せなければ例外。 */
  erase(workId: string): Promise<void>;
  state(workId: string): KeptState;
  subscribe(listener: () => void): () => void;
  /** 待たずに、残っているものを送る（つながったとき、画面が隠れるとき）。 */
  flush(): void;
}

/** 送り口。done：残った。refused：断られた。例外：つながらない（あとで送り直す）。 */
export interface KeptPort {
  save(workId: string, save: StaffKeptSave): Promise<"done" | "refused">;
  erase(workId: string): Promise<void>;
}

interface Entry {
  state: KeptState;
  /** いちばん新しい中身と、その番号（書くたびに増える）。 */
  latest: StaffKept;
  version: number;
  /** 片づいた（残った、または断られた）番号。version より小さければ、送り残しがある。 */
  settled: number;
  /** 送っている数。ふつうは1つまで。画面が隠れるときだけ、前の返事を待たずに送る。 */
  sending: number;
  timer?: ReturnType<typeof setTimeout>;
  erasing: boolean;
}

/** 続けて書くとき、送る間隔。 */
const pace = 400;
/** つながらないとき、送り直す間隔。 */
const retry = 3000;

export function createKeeper(port: KeptPort): Keeper {
  const opening = newId();
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let seq = 0;

  function entryOf(workId: string): Entry {
    const entry = entries.get(workId) ?? {
      state: "saved",
      latest: [],
      version: 0,
      settled: 0,
      sending: 0,
      erasing: false,
    };
    entries.set(workId, entry);
    return entry;
  }
  function turn(entry: Entry, state: KeptState) {
    if (entry.state === state) return;
    entry.state = state;
    for (const listener of listeners) listener();
  }
  const unsent = (entry: Entry) => entry.version > entry.settled && !entry.erasing;
  function later(workId: string, entry: Entry, ms: number) {
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => {
      entry.timer = undefined;
      if (unsent(entry) && !entry.sending) void send(workId, entry);
    }, ms);
  }
  async function send(workId: string, entry: Entry) {
    clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.sending += 1;
    const { version, latest } = entry;
    if (entry.state !== "waiting") turn(entry, "saving");
    const result = await port.save(workId, { opening, seq: ++seq, entries: latest }).catch((): "waiting" => "waiting");
    entry.sending -= 1;
    if (result !== "waiting") entry.settled = Math.max(entry.settled, version);
    if (entry.sending || entry.erasing) return;
    if (!unsent(entry)) turn(entry, result === "refused" ? "refused" : "saved");
    else {
      turn(entry, result === "waiting" ? "waiting" : "saving");
      later(workId, entry, result === "waiting" ? retry : pace);
    }
  }

  return {
    put(workId, kept) {
      const entry = entryOf(workId);
      if (entry.erasing) return;
      entry.latest = kept;
      entry.version += 1;
      // 送っている間と、待っている間は、終わってから新しいものを送る。
      if (!entry.sending && entry.timer === undefined) void send(workId, entry);
    },
    async erase(workId) {
      const entry = entryOf(workId);
      entry.erasing = true;
      try {
        // 送っている途中のものが、消したあとに届かないようにする。
        while (entry.sending) await new Promise((resolve) => setTimeout(resolve, 20));
        await port.erase(workId);
        entry.settled = entry.version;
        turn(entry, "saved");
      } finally {
        entry.erasing = false;
        // 消せなかったら、送り残しは、あとで送る。
        if (unsent(entry)) later(workId, entry, retry);
      }
    },
    state: (workId) => entries.get(workId)?.state ?? "saved",
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    flush() {
      for (const [workId, entry] of entries) if (unsent(entry)) void send(workId, entry);
    },
  };
}

/** 1回の送りを待つ時間。過ぎたら、つながらないと見て送り直す。 */
const patience = 10_000;
/** ページを閉じても送り切れる大きさ（ブラウザの決まりは64KB）。 */
const keepaliveBytes = 60_000;

const server: KeptPort = {
  async save(workId, save) {
    const body = new TextEncoder().encode(JSON.stringify(save));
    const response = await fetch(`/api/staff/works/${workId}/kept`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
      keepalive: body.byteLength <= keepaliveBytes,
      signal: AbortSignal.timeout(patience),
    });
    if (response.ok) return "done";
    // ログインが切れたとき（401）と、サーバーの不調は、あとで送り直す。
    if ([400, 403, 404, 413].includes(response.status)) return "refused";
    throw new Error("残せませんでした。");
  },
  async erase(workId) {
    const response = await fetch(`/api/staff/works/${workId}/kept`, {
      method: "DELETE",
      signal: AbortSignal.timeout(patience),
    });
    if (!response.ok) throw new Error("消せませんでした。");
  },
};

/** サーバーに残すもの。画面のどこから開いても、同じものを使う。 */
export const keeper = createKeeper(server);
addEventListener("online", () => keeper.flush());
addEventListener("pagehide", () => keeper.flush());
document.addEventListener("visibilitychange", () => keeper.flush());

export const useKeptState = (from: Keeper, workId: string) =>
  useSyncExternalStore(from.subscribe, () => from.state(workId));
