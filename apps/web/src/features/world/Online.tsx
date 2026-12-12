import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { playerAddress, type Command, type HarbourImport, type WorldView } from "@aurora/contracts";
import { createWorldStore, prepareCommand, type GameTransport } from "../../net/index.ts";
import {
  describeFile,
  fileLabel,
  playerNameSchema,
  readName,
  savedDate,
  slotNumber,
  slots,
  type FileChange,
  type IslandFile,
  type Slot,
} from "./files.ts";
import type { Move } from "./game.ts";
import { Glyph } from "./Glyph.tsx";
import Harbour from "./Harbour.tsx";
import { Sheet } from "./Panels.tsx";
import { Prologue } from "./Prologue.tsx";
import { readFiles } from "./save.ts";
import { HiddenTrials } from "./Trial.tsx";
import { commandFor, commandForChange, harbourFromView, importFrom, portraitCommands, prologueFile } from "./server.ts";
import "./opening.css";

type DeviceFile = { slot: Slot; file: IslandFile };

/** タイトルの文字（端末の港と、アカウントの港で同じ）。 */
export function Wordmark() {
  return (
    <header className="is-wordmark">
      <div className="is-emblem">
        <i />
        <Glyph name="compass" size={28} />
        <i />
      </div>
      <h1>Aurora</h1>
      <p>汐灯港</p>
    </header>
  );
}

/** 入口を開くまでの間。タイトルの文字を先に出し、航海記録の欄で待つ。 */
export function TitleWait({ label }: { label: string }) {
  return (
    <main className="is-title" aria-busy="true">
      <div className="is-title-content">
        <Wordmark />
        <section className="is-register" aria-label="航海記録">
          <p className="is-account-note" role="status">
            {label}
          </p>
        </section>
      </div>
    </main>
  );
}

/**
 * ログインした利用者の港（T-098）。写しと出来事（createWorldStore）で動き、変えるときは命令を送る。
 * 写しに港がなければ（港をつないでいないサーバー）、onDevice で端末の港に戻す。
 */
export function OnlineHarbour({
  start,
  transport,
  readDevice = readFiles,
  onDevice,
}: {
  start: "town" | "studio";
  transport: GameTransport;
  /** この端末の航海記録（取り込む候補）。 */
  readDevice?: () => Promise<(IslandFile | null)[]>;
  onDevice: () => void;
}) {
  const [store] = useState(() => createWorldStore(transport));
  const { view } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    store.start();
    return () => store.stop();
  }, [store]);
  const missing = view !== undefined && view.harbour === undefined;
  useEffect(() => {
    if (missing) onDevice();
  }, [missing, onDevice]);
  if (!view?.harbour) return <TitleWait label="航海記録を読んでいます" />;
  return <Account view={view} start={start} transport={transport} readDevice={readDevice} />;
}

function Account({
  view,
  start,
  transport,
  readDevice,
}: {
  view: WorldView;
  start: "town" | "studio";
  transport: GameTransport;
  readDevice: () => Promise<(IslandFile | null)[]>;
}) {
  const record = view.harbour?.record ?? null;
  const [stage, setStage] = useState<"title" | "naming" | "inside">("title");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [device, setDevice] = useState<DeviceFile[]>([]),
    [picking, setPicking] = useState(false),
    [chosen, choose] = useState<DeviceFile | null>(null),
    [name, setName] = useState("社長");
  const lock = useRef(false);
  useEffect(() => {
    let alive = true;
    readDevice().then(
      (rows) => {
        if (!alive) return;
        setDevice(
          rows.flatMap((file, index) => {
            const slot = slots[index];
            return file && slot ? [{ slot, file }] : [];
          }),
        );
      },
      // この端末に記録を保存できなければ、取り込む記録はない。
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [readDevice]);

  /** 命令を送る。断られたら、その一文で投げる。 */
  async function send(command: Command) {
    const result = await prepareCommand(transport, command).send();
    if (!result.ok) throw new Error(result.message);
  }
  async function act(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "送れませんでした。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const advance = (change: FileChange) =>
    act(async () => {
      await send(commandForChange(change));
      setStage("inside");
    });
  function title() {
    setStage("title");
    setError("");
  }
  function closePicker() {
    setPicking(false);
    choose(null);
    setError("");
  }
  const importChosen = () =>
    act(async () => {
      if (!chosen) return;
      const player = chosen.file.phase === "legacy" ? readName(playerNameSchema, name) : undefined;
      let copy: HarbourImport;
      try {
        copy = importFrom(chosen.file, player);
      } catch {
        throw new Error("この記録は形が合わないため、取り込めませんでした。");
      }
      await send({ type: "harbour.import", record: copy });
      // 立ち絵は会社ごとに送る。送れなかった絵は、社員の設定から選び直せる。
      let missed = 0;
      for (const command of portraitCommands(chosen.file)) {
        await send(command).catch(() => {
          missed++;
        });
      }
      closePicker();
      setNotice(missed ? "立ち絵の一部を取り込めませんでした。社員の設定から選び直してください。" : "");
      setStage("inside");
    });

  if (stage === "naming" && !record) {
    return <Prologue file={null} onTitle={title} onMove={advance} busy={busy} error={error} />;
  }
  if (stage !== "title" && record) {
    const harbour = harbourFromView(view);
    if (harbour) {
      return (
        <Harbour
          start={start}
          game={harbour.town}
          online={harbour.works}
          notice={notice}
          player={playerAddress(record.player).name}
          onMove={async (move: Move) => {
            await send(commandFor(move, harbour.town));
          }}
          onCommand={send}
          onRename={async (player) => {
            await send(commandForChange({ type: "rename", player }));
          }}
          onTitle={title}
        />
      );
    }
    return (
      <Prologue
        key={record.phase}
        file={prologueFile(record)}
        onTitle={title}
        onMove={advance}
        busy={busy}
        error={error}
      />
    );
  }
  if (stage !== "title") {
    // 命令は通った。記録が出来事で届くまで待つ。
    return <TitleWait label="航海記録を開いています" />;
  }
  const town = harbourFromView(view)?.town;
  return (
    <main className="is-title" aria-busy={busy}>
      {/* 表紙にいる間も、社員が作ったものを動かして確かめる（T-103）。 */}
      <HiddenTrials runs={view.staff?.runs ?? []} send={send} />
      <div className="is-title-content">
        <Wordmark />
        <section className="is-register" aria-label="アカウントの航海記録">
          <h2>
            <Glyph name="book" /> 航海記録
          </h2>
          {record ? (
            <div className="is-files">
              <button
                type="button"
                className="is-file"
                aria-pressed="true"
                aria-label={"アカウントの航海記録 " + record.player}
                onClick={() => setStage("inside")}
              >
                <span className="is-num">
                  <Glyph name="compass" size={17} />
                </span>
                <span className="is-entry">
                  <strong>{record.player}</strong>
                  <small>
                    {town
                      ? town.companies[0]?.name +
                        " · " +
                        (record.source === "device" ? "端末から取り込んだ港" : "アカウントの港")
                      : record.phase === "arrival"
                        ? "島に到着"
                        : record.phase === "partners"
                          ? "相棒との出会い"
                          : "開業の準備"}
                  </small>
                </span>
                <time dateTime={record.updatedAt}>{savedDate.format(new Date(record.updatedAt))}</time>
              </button>
            </div>
          ) : (
            <p className="is-account-note">アカウントの航海記録は、まだありません。</p>
          )}
          <div className="is-commands">
            {record ? (
              <button className="is-primary" onClick={() => setStage("inside")}>
                続きから
              </button>
            ) : (
              <>
                <button
                  className="is-primary"
                  onClick={() => {
                    setError("");
                    setStage("naming");
                  }}
                >
                  はじめから
                </button>
                {device.length > 0 && (
                  <button
                    onClick={() => {
                      setError("");
                      setPicking(true);
                    }}
                  >
                    この端末の記録を取り込む
                  </button>
                )}
              </>
            )}
          </div>
          {(error || notice) && !picking && <p role="status">{error || notice}</p>}
        </section>
      </div>
      {picking && !record && (
        <Sheet title="この端末の記録を取り込む" onClose={closePicker}>
          {chosen ? (
            <form
              className="is-confirm"
              onSubmit={(e) => {
                e.preventDefault();
                void importChosen();
              }}
            >
              <p>
                「{fileLabel(chosen.file)}」の航海記録を、アカウントに取り込みますか？
                会社・作品・コインがアカウントに移ります。取り込みは1回だけです。この端末の記録は消えません。
              </p>
              {chosen.file.phase === "legacy" && (
                <label className="is-import-name">
                  あなたの名前
                  <input
                    autoComplete="off"
                    maxLength={20}
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              )}
              {error && <p role="alert">{error}</p>}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    choose(null);
                    setError("");
                  }}
                >
                  選び直す
                </button>
                <button disabled={busy}>取り込む</button>
              </div>
            </form>
          ) : (
            <div className="is-import">
              <p>取り込む記録を選んでください。</p>
              <div className="is-files">
                {device.map(({ slot, file }) => (
                  <button
                    type="button"
                    className="is-file"
                    key={slot}
                    aria-label={"ファイル" + slot + " " + fileLabel(file)}
                    onClick={() => choose({ slot, file })}
                  >
                    <span className="is-num">{slotNumber(slot)}</span>
                    <span className="is-entry">
                      <strong>{fileLabel(file)}</strong>
                      <small>{describeFile(file)}</small>
                    </span>
                    <time dateTime={file.savedAt}>{savedDate.format(new Date(file.savedAt))}</time>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Sheet>
      )}
    </main>
  );
}
