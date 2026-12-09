import { useState } from "react";
import { playerAddress } from "@aurora/contracts";
import { cast } from "./game.ts";
import { founders, slotNumber, type FileChange, type IslandFile, type Slot } from "./files.ts";
import { Glyph } from "./Glyph.tsx";
import "./opening.css";

/**
 * 会社を開くまでの序章（名前、島への到着、相棒選び、会社の名前）。
 * 端末の記録（ファイルの番号つき）と、アカウントの航海記録（slot なし。T-098）の両方で使う。
 */
export function Prologue({
  file,
  slot,
  onTitle,
  onMove,
  busy,
  error,
}: {
  file: IslandFile | null;
  /** 端末の記録の番号。アカウントの航海記録では省く。 */
  slot?: Slot;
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
        <span>{slot ? "FILE " + slotNumber(slot) : "ACCOUNT"}</span>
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
