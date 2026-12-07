import { useMemo, type CSSProperties } from "react";
import { Glyph } from "./Glyph.tsx";
import { Worker } from "./Worker.tsx";
import { fixtureArt, floorCells, groundStyle, interiorFor, type Footprint, type Fixture } from "./interiors.ts";
import type { Company, Town } from "./game.ts";

export function Room({
  company,
  game,
  gallery,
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
  gallery: boolean;
  paused: boolean;
  person: () => void;
  shelf: () => void;
  desk: () => void;
  scope: () => void;
  equipment: () => void;
  back: () => void;
}) {
  const roomId = gallery ? "gallery" : company.id;
  const plan = interiorFor(roomId);
  const { archive, telescope } = game;
  const furniture = useMemo(() => {
    // 机は最初からある（話す・文章）。ほかの設備は置いたときだけ。
    const installed: Record<Fixture, boolean> = { desk: true, shelf: archive, scope: telescope };
    return (Object.keys(fixtureArt) as Fixture[]).flatMap((id) => {
      const base = plan.fixtures[id];
      return installed[id] && base ? [{ id, base, ...fixtureArt[id] }] : [];
    });
  }, [plan, archive, telescope]);
  const cells = useMemo(
    () =>
      floorCells(
        plan,
        furniture.map((f) => f.base),
      ),
    [plan, furniture],
  );
  const actions = { shelf, desk, scope };
  const [cols, rows] = plan.size;
  const spot = ([x, y, w, h]: Footprint) => ({
    left: (x / cols) * 100 + "%",
    top: (y / rows) * 100 + "%",
    width: (w / cols) * 100 + "%",
    height: (h / rows) * 100 + "%",
  });
  const name = gallery ? "灯台ギャラリー" : company.name;
  return (
    <section
      className={"wm-room " + (gallery ? "ws-gallery" : "ws-workshop")}
      aria-label={name + "の室内"}
      data-room={roomId}
      style={{ "--interior-art": "url(" + plan.image + ")", "--interior-ratio": cols / rows } as CSSProperties}
    >
      <div className="wm-room-head">
        <button onClick={back}>
          <Glyph name="back" />
          街に戻る
        </button>
        <h2>{name}</h2>
      </div>
      <div className="ws-floor-view">
        <div className="ws-floor">
          <img className="ws-floor-art" src={plan.image} alt={plan.description} draggable="false" />
          {plan.gallery ? (
            <>
              <button
                className="ws-gallery-spot"
                style={spot(plan.gallery.shelves)}
                onClick={shelf}
                aria-label="ギャラリーの展示棚を見る"
              >
                <span>
                  <Glyph name="pin" size={15} />
                  展示棚
                </span>
              </button>
              <button
                className="ws-gallery-spot"
                style={spot(plan.gallery.counter)}
                onClick={desk}
                aria-label="ギャラリーの受付で作品を街に出す"
              >
                <span>
                  <Glyph name="quill" size={15} />
                  受付
                </span>
              </button>
              <button
                className="ws-keeper"
                style={{ ...groundStyle(plan.gallery.keeper, plan.size), height: (100 * 1.75) / rows + "%" }}
                onClick={person}
                aria-label="ギャラリーの主・律に話す"
              >
                <img src="/world/interiors/seller.webp" alt="" draggable="false" />
                <span aria-hidden="true">···</span>
              </button>
            </>
          ) : (
            <>
              {furniture.map(({ id, base: [x, y, width, depth], height, image, name: label }) => (
                <button
                  className="ws-prop"
                  key={id}
                  data-fixture={id}
                  onClick={actions[id]}
                  aria-label={label + "を使う"}
                  style={{
                    ...groundStyle([x + width / 2 - 0.5, y + depth - 1], plan.size),
                    height: (height / rows) * 100 + "%",
                    width: ((width + 0.18) / cols) * 100 + "%",
                  }}
                >
                  <img src={image} alt="" draggable="false" />
                  <span>{label}</span>
                </button>
              ))}
              <Worker key={company.id} company={company} plan={plan} cells={cells} paused={paused} talk={person} />
            </>
          )}
          <button
            className="ws-door"
            style={groundStyle(plan.door, plan.size)}
            onClick={back}
            aria-label="入口から街へ出る"
          >
            <Glyph name="arrow" size={19} />
          </button>
        </div>
      </div>
      <nav className="wm-room-actions" aria-label="室内の操作">
        {gallery ? (
          <>
            <button onClick={shelf}>
              <Glyph name="pin" />
              展示棚
            </button>
            <button onClick={desk}>
              <Glyph name="quill" />
              受付
            </button>
          </>
        ) : (
          <>
            <button onClick={equipment}>
              <Glyph name="gear" />
              設備
            </button>
            {furniture.map((f) => (
              <button key={f.id} onClick={actions[f.id]}>
                {f.name}
              </button>
            ))}
          </>
        )}
        <button className="wm-room-talk" onClick={person}>
          <Glyph name="people" />
          <span>{gallery ? "律" : company.agent}に話す</span>
        </button>
      </nav>
    </section>
  );
}
