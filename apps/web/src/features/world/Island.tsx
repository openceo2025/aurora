import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { InteriorLab } from "./InteriorLab.tsx";
import { isInterior } from "./interiors.ts";
import { playerAddress } from "@aurora/contracts";
import { cast, type Move } from "./game.ts";
import { founders, slots, scenery, type FileChange, type IslandFile, type Slot } from "./files.ts";
import { readFiles, writeFile } from "./save.ts";
import { Glyph } from "./Glyph.tsx";
import { Sheet } from "./Panels.tsx";
import Harbour from "./Harbour.tsx";
import "./opening.css";

const EMPTY = [null, null, null];
const date = new Intl.DateTimeFormat("ja-JP", {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Tokyo",
});
const number = (slot: Slot) => String(slot).padStart(2, "0");
function description(file: IslandFile) {
  if (file.phase === "legacy") return "これまでの港の記録";
  if (file.phase === "harbour") return file.town.companies[0]!.name + " · " + scenery(file.town).label;
  return file.phase === "arrival" ? "島に到着" : file.phase === "partners" ? "相棒との出会い" : "開業の準備";
}

export default function Island({ start = "town" }: { start?: "town" | "studio" }) {
  const { pathname } = useLocation();
  const [search] = useSearchParams();
  const id = search.get("interior");
  if ((pathname === "/" || pathname === "/lab/world") && isInterior(id)) return <InteriorLab key={id} id={id} />;
  return <Voyage start={start} />;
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
        <header className="is-wordmark">
          <div className="is-emblem">
            <i />
            <Glyph name="compass" size={28} />
            <i />
          </div>
          <h1>Aurora</h1>
          <p>汐灯港</p>
        </header>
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
                  <span className="is-num">{number(n)}</span>
                  <span className="is-entry">
                    <strong>{f ? (f.phase === "legacy" ? "以前の記録" : f.player) : "空きファイル"}</strong>
                    {f && <small>{description(f)}</small>}
                  </span>
                  {f ? (
                    <time dateTime={f.savedAt}>{date.format(new Date(f.savedAt))}</time>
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
        <Sheet title={"ファイル" + number(slot) + "を消す"} onClose={() => setErase(null)}>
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

function Prologue({
  file,
  slot,
  onTitle,
  onMove,
  busy,
  error,
}: {
  file: IslandFile | null;
  slot: Slot;
  onTitle: () => void;
  onMove: (change: FileChange) => Promise<void>;
  busy: boolean;
  error: string;
}) {
  const [value, setValue] = useState(file?.phase === "founding" ? "汐風制作室" : "社長");
  const name = file && file.phase !== "legacy" ? playerAddress(file.player).name : "";
  const naming = !file || file.phase === "legacy",
    partner = file?.phase === "founding" ? file.partner : null;
  const isChoosing = file?.phase === "partners";
  const actor = partner ?? "seller";
  const submit = (change: FileChange) => {
    if (!busy) void onMove(change);
  };
  return (
    <main className={"is-prologue " + (isChoosing ? "is-choosing" : "")} aria-busy={busy}>
      <header className="is-chapter">
        <button onClick={onTitle} disabled={busy}>
          <Glyph name="back" /> 航海記録
        </button>
        <span>FILE {number(slot)}</span>
      </header>
      {isChoosing ? (
        <section className="is-cast-choice">
          <h1>一緒に会社を始める相棒は？</h1>
          <div>
            {founders.map((id) => (
              <button
                key={id}
                disabled={busy}
                onClick={() => submit({ type: "choose", partner: id })}
                aria-label={cast[id].name + "を相棒にする"}
              >
                <img src={"/world/" + id + "-portrait.webp"} alt="" />
                <span>
                  <small>{cast[id].role}</small>
                  <b>{cast[id].name}</b>

                  <Glyph name="arrow" />
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <div className="is-scene">
          <img
            className="is-standing"
            src={"/world/" + actor + "-portrait.webp"}
            alt={(partner ? cast[partner].name : "律") + "の立ち絵"}
          />
          <section className="is-speech">
            <span className="is-speaker">
              {partner ? "共同創業者候補" : "灯台ギャラリーの主"} <b>{partner ? cast[partner].name : "律"}</b>
              <small>AI</small>
            </span>
            {naming ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submit({ type: file ? "adopt" : "start", player: value });
                }}
              >
                <h1>{file ? "また会えたのう。お名前を聞かせておくれ。" : "よう来なさった。なんとお呼びしようか。"}</h1>
                <label>
                  あなたの名前
                  <input
                    autoComplete="off"
                    maxLength={20}
                    required
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                </label>
                <button className="is-primary" disabled={busy || !value.trim()}>
                  {file ? "この名前で再開" : "この名前で始める"} <Glyph name="arrow" />
                </button>
              </form>
            ) : file.phase === "arrival" ? (
              <>
                <h1>{name}、ここが汐灯港じゃ。</h1>
                <p>
                  島は航路の端っこでな。若い者は仕事を探して、みんな海の向こうへ渡ってしもうた。この広場も、昔は市でにぎわったもんじゃよ。
                </p>
                <p>それでも、またここで仕事を始めたいという子がおる。会っていかんか。</p>
                <button className="is-primary" disabled={busy} onClick={() => submit({ type: "listen" })}>
                  相棒に会う <Glyph name="arrow" />
                </button>
              </>
            ) : partner ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submit({ type: "found", name: value });
                }}
              >
                <h1>{name}、一緒に会社を始めよう。</h1>
                <p>
                  {
                    {
                      mio: "時計広場の空き家、窓辺だけは明るいんです。あそこに二人の看板を出しませんか。",
                      kai: "あの海の見える部屋、借りられるって。看板の文字は僕が刷るよ。",
                      ritsu: "ずっと閉まっていた広場の工房だ。僕らの名前で、もう一度扉を開けよう。",
                      nagi: "あの窓、午前中がいちばんいい光。二人で使うなら、看板は私が描く。",
                      ren: "広場にちょうどいい部屋があるんです。さあ、僕らの工房に名前を付けましょう。",
                    }[partner]
                  }
                </p>
                <label>
                  会社の名前
                  <input value={value} maxLength={42} required onChange={(e) => setValue(e.target.value)} />
                </label>
                <button className="is-primary" disabled={busy || !value.trim()}>
                  二人で会社を設立 <Glyph name="arrow" />
                </button>
                <button
                  type="button"
                  className="is-back"
                  disabled={busy}
                  onClick={() => submit({ type: "reconsider" })}
                >
                  相棒を選び直す
                </button>
              </form>
            ) : null}
          </section>
        </div>
      )}
      {error && (
        <p className="is-error" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
