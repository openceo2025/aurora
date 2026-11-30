import { useLayoutEffect, useRef } from "react";
import { Glyph } from "./Glyph.tsx";
import { Worker } from "./Worker.tsx";
import type { Company, Town } from "./game.ts";

export function Room({
  company,
  game,
  books,
  paused,
  person,
  shelf,
  desk,
  scope,
  equipment,
  back,
}: {
  company: Company;
  game: Town;
  books: boolean;
  paused: boolean;
  person: () => void;
  shelf: () => void;
  desk: () => void;
  scope: () => void;
  equipment: () => void;
  back: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const v = viewport.current;
    if (v) v.scrollLeft = v.scrollWidth * (books ? 0.57 : 0.5) - v.clientWidth / 2;
  }, [books, company.id]);
  const furniture = [
    { id: "shelf", name: "資料棚", installed: game.archive, use: shelf },
    { id: "desk", name: "編集机", installed: game.press, use: desk },
    { id: "scope", name: "望遠鏡", installed: game.telescope, use: scope },
  ].filter((f) => f.installed);
  return (
    <section
      className={"wm-room " + (books ? "ws-bookshop" : "ws-workshop")}
      aria-label={books ? "灯台書房の店内" : company.name + "の室内"}
    >
      <div className="wm-room-head">
        <button onClick={back}>
          <Glyph name="back" />
          街に戻る
        </button>
        <h2>{books ? "灯台書房" : company.name}</h2>
      </div>
      <div
        className="wm-room-camera"
        ref={viewport}
        onWheel={(e) => {
          if (!e.deltaX) e.currentTarget.scrollLeft += e.deltaY;
        }}
        tabIndex={0}
        aria-label="室内を横に見回す"
      >
        <div className="wm-room-art">
          <img
            src={books ? "/world/bookroom.webp" : "/world/workroom.webp"}
            alt={books ? "港に面した三連窓のある書店" : "海を望む三連窓と緑の板壁、光が差す木の床"}
            draggable="false"
          />
          {books ? (
            <>
              <button className="wm-room-point wm-room-shelf" onClick={shelf}>
                <Glyph name="book" />
                本棚
              </button>
              <button className="wm-room-point wm-room-desk" onClick={desk}>
                <Glyph name="quill" />
                刊行台
              </button>
              <button className="wm-room-actor" onClick={person} aria-label="書店員・律に話す">
                <span>···</span>
                <img src="/world/seller.png" alt="" />
              </button>
            </>
          ) : (
            <>
              {furniture.map((f) => (
                <button className={"ws-prop ws-prop-" + f.id} key={f.id} onClick={f.use} aria-label={f.name + "を使う"}>
                  <img src={"/world/prop-" + f.id + ".webp"} alt="" draggable="false" />
                  <span>{f.name}</span>
                </button>
              ))}
              <Worker
                key={company.id}
                company={company}
                furnished={furniture.length > 0}
                paused={paused}
                talk={person}
              />
            </>
          )}
        </div>
      </div>
      <nav className="wm-room-actions" aria-label="室内の操作">
        {books ? (
          <>
            <button onClick={shelf}>
              <Glyph name="book" />
              本棚
            </button>
            <button onClick={desk}>
              <Glyph name="quill" />
              刊行台
            </button>
          </>
        ) : (
          <>
            <button onClick={equipment}>
              <Glyph name="gear" />
              設備
            </button>
            {furniture.map((f) => (
              <button key={f.id} onClick={f.use}>
                {f.name}
              </button>
            ))}
          </>
        )}
        <button className="wm-room-talk" onClick={person}>
          <Glyph name="people" />
          {books ? "律" : company.agent}に話す
        </button>
      </nav>
    </section>
  );
}
