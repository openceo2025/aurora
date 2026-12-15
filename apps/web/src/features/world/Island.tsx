import { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, useLocation, useSearchParams } from "react-router";
import { InteriorLab } from "./InteriorLab.tsx";
import { TogetherLab } from "./TogetherLab.tsx";
import { isInterior } from "./interiors.ts";
import { playerAddress } from "@aurora/contracts";
import { httpEntry, type EntryApi } from "../entry/api.ts";
import { createHttpTransport, type GameTransport } from "../../net/index.ts";
import type { Move } from "./game.ts";
import { describeFile, savedDate, slotNumber, slots, type FileChange, type IslandFile, type Slot } from "./files.ts";
import { readFiles, writeFile } from "./save.ts";
import { Glyph } from "./Glyph.tsx";
import { Sheet } from "./Panels.tsx";
import Harbour from "./Harbour.tsx";
import { OnlineHarbour, TitleWait, Wordmark } from "./Online.tsx";
import { Prologue } from "./Prologue.tsx";
import { routeFor, type HarbourRoute } from "./server.ts";
import "./opening.css";

const EMPTY = [null, null, null];

export default function Island({ start = "town" }: { start?: "town" | "studio" }) {
  const { pathname } = useLocation();
  const [search] = useSearchParams();
  const id = search.get("interior");
  if ((pathname === "/" || pathname === "/lab/world") && isInterior(id)) return <InteriorLab key={id} id={id} />;
  const together = Number(search.get("together"));
  if (pathname === "/lab/world" && together > 0) return <TogetherLab key={together} count={together} />;
  // 試しの部屋は、いつも端末の港（サーバーなしで見られる）。
  if (pathname === "/lab/world") return <Voyage start={start} />;
  return <Gate start={start} />;
}

/**
 * 港の経路を決める（T-098）。
 * ログインの状態が読めない、またはログインが用意されていなければ端末の港。ログインが要るなら /account へ。
 * ログインしていて、写しに港があればサーバーの港（なければ端末の港）。
 */
export function Gate({
  start,
  entry = httpEntry,
  transport,
  readDevice = readFiles,
}: {
  start: "town" | "studio";
  entry?: EntryApi;
  transport?: GameTransport;
  readDevice?: () => Promise<(IslandFile | null)[]>;
}) {
  const [route, setRoute] = useState<HarbourRoute | "checking">("checking");
  const [server] = useState(() => transport ?? createHttpTransport());
  useEffect(() => {
    const abort = new AbortController();
    entry.read(abort.signal).then(
      (status) => {
        if (!abort.signal.aborted) setRoute(routeFor(status));
      },
      () => {
        if (!abort.signal.aborted) setRoute(routeFor(undefined));
      },
    );
    return () => abort.abort();
  }, [entry]);
  const toDevice = useCallback(() => setRoute("device"), []);
  // 決まるまで、タイトルの文字を先に出しておく（どちらの港も同じタイトル）。
  if (route === "checking") return <TitleWait label="航海記録を読んでいます" />;
  if (route === "account") return <Navigate to="/account" replace />;
  if (route === "device") return <Voyage start={start} />;
  return <OnlineHarbour start={start} transport={server} readDevice={readDevice} onDevice={toDevice} />;
}

function Voyage({ start }: { start: "town" | "studio" }) {
  const [files, setFiles] = useState<(IslandFile | null)[]>(EMPTY),
    [slot, setSlot] = useState<Slot>(1),
    [token, enter] = useState<string | null>(null);
  const [naming, setNaming] = useState(false),
    [erase, setErase] = useState<{ slot: Slot; token: string } | null>(null);
  const [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    channel = useRef<BroadcastChannel | null>(null);
  const refresh = useCallback(async () => {
    const rows = await readFiles();
    setFiles(rows);
    setReady(true);
  }, []);
  useEffect(() => {
    let alive = true;
    const update = () => {
      if (alive)
        void refresh().catch(() => {
          if (alive) setError("このブラウザに航海記録を保存できません。保存設定を確認してください。");
        });
    };
    update();
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("aurora-harbour-files");
      channel.current.onmessage = update;
    }
    window.addEventListener("focus", update);
    return () => {
      alive = false;
      window.removeEventListener("focus", update);
      channel.current?.close();
      channel.current = null;
    };
  }, [refresh]);
  const selected = files[slot - 1] ?? null;
  const active = token !== null && selected?.token === token ? selected : null;
  const expired = token !== null && !active;
  function menu() {
    enter(null);
    setNaming(false);
    setErase(null);
    setError("");
  }
  function choose(n: Slot) {
    setSlot(n);
    menu();
  }
  async function write(change: FileChange, wanted = active?.token ?? null) {
    if (lock.current) throw new Error("記録を保存中です。");
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await writeFile(slot, wanted, change);
      setFiles((rows) => rows.map((r, i) => (i === slot - 1 ? next : r)));
      channel.current?.postMessage(slot);
      return next;
    } catch (e) {
      await refresh().catch(() => {});
      throw e;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function advance(change: FileChange) {
    try {
      const next = await write(change);
      enter(next?.token ?? null);
      setNaming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存できませんでした。");
    }
  }
  async function deleteSelected() {
    if (!erase || erase.slot !== slot) return;
    try {
      await write({ type: "erase" }, erase.token);
      menu();
    } catch (e) {
      setErase(null);
      setError(e instanceof Error ? e.message : "消去できませんでした。");
    }
  }
  if (active?.phase === "harbour") {
    const work = async (move: Move) => {
      await write({ type: "work", move }, active.token);
    };
    return (
      <Harbour
        key={active.token}
        start={start}
        game={active.town}
        player={playerAddress(active.player).name}
        slot={slot}
        onRename={async (player) => {
          await write({ type: "rename", player }, active.token);
        }}
        onMove={work}
        onTitle={menu}
      />
    );
  }
  if (active || naming) {
    return (
      <Prologue
        key={active?.phase ?? "new"}
        file={active}
        slot={slot}
        onTitle={menu}
        onMove={advance}
        busy={busy}
        error={error}
      />
    );
  }
  return (
    <main className="is-title" aria-busy={busy}>
      <div className="is-title-content">
        <Wordmark />
        <section className="is-register" aria-label="ファイル選択">
          <h2>
            <Glyph name="book" /> 航海記録
          </h2>
          <div className="is-files">
            {slots.map((n) => {
              const f = files[n - 1];
              return (
                <button
                  type="button"
                  className="is-file"
                  key={n}
                  aria-label={"ファイル" + n + " " + (f ? (f.phase === "legacy" ? "以前の記録" : f.player) : "空き")}
                  aria-pressed={n === slot}
                  onClick={() => choose(n)}
                >
                  <span className="is-num">{slotNumber(n)}</span>
                  <span className="is-entry">
                    <strong>{f ? (f.phase === "legacy" ? "以前の記録" : f.player) : "空きファイル"}</strong>
                    {f && <small>{describeFile(f)}</small>}
                  </span>
                  {f ? (
                    <time dateTime={f.savedAt}>{savedDate.format(new Date(f.savedAt))}</time>
                  ) : (
                    <Glyph name="quill" size={17} />
                  )}
                </button>
              );
            })}
          </div>
          <div className="is-commands">
            <button
              className={!selected ? "is-primary" : ""}
              disabled={!ready || !!selected}
              onClick={() => {
                menu();
                setNaming(true);
              }}
            >
              はじめから
            </button>
            <button
              className={selected ? "is-primary" : ""}
              disabled={!selected}
              onClick={() => {
                setError("");
                enter(selected?.token ?? null);
              }}
            >
              続きから
            </button>
            <button
              className="is-delete"
              disabled={!selected}
              onClick={() => selected && setErase({ slot, token: selected.token })}
            >
              ファイルを消す
            </button>
          </div>
          {(error || expired) && (
            <p role="status">{error || "別の画面でファイルが変更されました。記録を選び直してください。"}</p>
          )}
        </section>
      </div>
      {erase && (
        <Sheet title={"ファイル" + slotNumber(slot) + "を消す"} onClose={() => setErase(null)}>
          <div className="is-confirm">
            <p>
              「{selected?.phase === "legacy" ? "以前の記録" : selected?.player}」の航海記録を消しますか？
              このファイルの会社・作品・コインを元に戻すことはできません。
            </p>
            <div>
              <button autoFocus onClick={() => setErase(null)}>
                やめる
              </button>
              <button disabled={busy} onClick={() => void deleteSelected()}>
                このファイルを消す
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </main>
  );
}
