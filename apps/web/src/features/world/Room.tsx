import { useLayoutEffect, useRef } from "react";
import { Glyph } from "./Glyph.tsx";
import type { Company } from "./game.ts";
export function Room({
  company,
  books,
  person,
  shelf,
  desk,
  back,
}: {
  company: Company;
  books: boolean;
  person: () => void;
  shelf: () => void;
  desk: () => void;
  back: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const v = viewport.current;
    if (!v) return;
    v.scrollLeft = v.scrollWidth * 0.57 - v.clientWidth / 2;
  }, [books, company.id]);
  const face = books ? "seller" : company.face;
  return (
    <section className="wm-room" aria-label={books ? "灯台書房の店内" : company.name + "の室内"}>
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
            alt={books ? "高い書架と梯子、港に面した三連窓のある書店" : "海を望む三連窓の下に机と画架を置いた制作室"}
            draggable="false"
          />
          <button className="wm-room-point wm-room-shelf" onClick={shelf}>
            <Glyph name="book" />
            {books ? "本棚" : "資料棚"}
          </button>
          <button className="wm-room-point wm-room-desk" onClick={desk}>
            <Glyph name="quill" />
            {books ? "刊行台" : "編集机"}
          </button>
          <button
            className="wm-room-actor"
            onClick={person}
            aria-label={(books ? "書店員・律" : company.agent) + "に話す"}
          >
            <span>···</span>
            <img src={"/world/" + face + ".png"} alt="" />
          </button>
        </div>
      </div>
      <nav className="wm-room-actions" aria-label="室内の操作">
        <button onClick={shelf}>
          <Glyph name="book" />
          {books ? "本棚" : "資料棚"}
        </button>
        <button onClick={desk}>
          <Glyph name="quill" />
          {books ? "刊行台" : "編集机"}
        </button>
        <button className="wm-room-talk" onClick={person}>
          <img src={!books && company.portrait ? company.portrait : "/world/" + face + "-portrait.webp"} alt="" />
          <span>
            <small>{books ? "AI書店員" : "AI社員"}</small>
            <b>{books ? "律" : company.agent}に話す</b>
          </span>
          <Glyph name="arrow" />
        </button>
      </nav>
    </section>
  );
}
