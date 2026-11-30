import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { plots, spots, type Town } from "./game.ts";
import { Glyph, type IconName } from "./Glyph.tsx";
import { scenery } from "./files.ts";
const width = 1600,
  height = 1040;
export type LocationId = keyof typeof spots | (typeof plots)[number]["id"];
export type Camera = { jump: (x: number, y: number) => void; zoom: (direction: number) => void };
type Point = { x: number; y: number };
type Props = {
  game: Town;
  camera: Ref<Camera>;
  onSite: (id: LocationId) => void;
  onPerson: (id: string) => void;
  onLook: (x: number, y: number) => void;
  labels: boolean;
  entering: LocationId | null;
};
const coords = (x: number, y: number): CSSProperties => ({ left: x, top: y });
export function HarbourMap({ game, camera, onSite, onPerson, onLook, labels, entering }: Props) {
  const view = useRef<HTMLDivElement>(null),
    size = useRef<HTMLDivElement>(null),
    plane = useRef<HTMLDivElement>(null);
  const scale = useRef(1),
    init = useRef(false),
    frames = useRef(0);
  const pointers = useRef(new Map<number, Point>()),
    travel = useRef({ x: 0, y: 0, at: 0, vx: 0, vy: 0, moved: false, distance: 0 });
  const [drag, setDrag] = useState(false);
  function look() {
    const v = view.current;
    if (v)
      onLook((v.scrollLeft + v.clientWidth / 2) / scale.current, (v.scrollTop + v.clientHeight / 2) / scale.current);
  }
  function place(x: number, y: number) {
    const v = view.current;
    if (!v) return;
    v.scrollLeft = x * scale.current - v.clientWidth / 2;
    v.scrollTop = y * scale.current - v.clientHeight / 2;
    look();
  }
  function setScale(next: number, pivot?: Point) {
    const v = view.current,
      s = size.current,
      p = plane.current;
    if (!v || !s || !p) return;
    const min = Math.max(v.clientWidth / width, v.clientHeight / height, 0.45);
    const z = Math.max(min, Math.min(3, next));
    const pt = pivot ?? { x: v.clientWidth / 2, y: v.clientHeight / 2 };
    const x = (v.scrollLeft + pt.x) / scale.current,
      y = (v.scrollTop + pt.y) / scale.current;
    scale.current = z;
    s.style.width = width * z + "px";
    s.style.height = height * z + "px";
    p.style.transform = "scale(" + z + ")";
    v.scrollLeft = x * z - pt.x;
    v.scrollTop = y * z - pt.y;
    look();
  }
  useImperativeHandle(camera, () => ({
    jump(x, y) {
      cancelAnimationFrame(frames.current);
      place(x, y);
    },
    zoom(direction) {
      cancelAnimationFrame(frames.current);
      setScale(scale.current * (direction > 0 ? 1.22 : 1 / 1.22));
    },
  }));
  useLayoutEffect(() => {
    const v = view.current;
    if (!v) return;
    function resize() {
      if (!v) return;
      const was = init.current;
      const x = was ? (v.scrollLeft + v.clientWidth / 2) / scale.current : !was && v.clientWidth < 640 ? 766 : 764;
      const y = was ? (v.scrollTop + v.clientHeight / 2) / scale.current : 530;
      setScale(was ? scale.current : Math.max(0.9, v.clientWidth / 1260));
      place(x, y);
      init.current = true;
    }
    resize();
    if (typeof ResizeObserver === "undefined") return;
    const ob = new ResizeObserver(resize);
    ob.observe(v);
    return () => ob.disconnect();
    // Camera methods read refs and the initial observer owns the viewport.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    function wheel(e: WheelEvent) {
      if (!v) return;
      e.preventDefault();
      cancelAnimationFrame(frames.current);
      if (e.ctrlKey || e.metaKey) {
        const r = v.getBoundingClientRect();
        setScale(scale.current * Math.exp(-e.deltaY * 0.006), { x: e.clientX - r.left, y: e.clientY - r.top });
      } else {
        v.scrollLeft += e.shiftKey ? e.deltaY : e.deltaX;
        v.scrollTop += e.shiftKey ? 0 : e.deltaY;
        look();
      }
    }
    v.addEventListener("wheel", wheel, { passive: false });
    return () => {
      v.removeEventListener("wheel", wheel);
      cancelAnimationFrame(frames.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    cancelAnimationFrame(frames.current);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 1)
      travel.current = { x: e.clientX, y: e.clientY, at: performance.now(), vx: 0, vy: 0, moved: false, distance: 0 };
    else {
      travel.current.moved = true;
      const [a, b] = Array.from(pointers.current.values());
      if (a && b) travel.current.distance = Math.hypot(a.x - b.x, a.y - b.y);
    }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const v = view.current,
      t = travel.current,
      old = pointers.current.get(e.pointerId);
    if (!old || !v) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      if (a && b) {
        const dist = Math.hypot(a.x - b.x, a.y - b.y),
          r = v.getBoundingClientRect();
        if (dist && t.distance)
          setScale((scale.current * dist) / t.distance, { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top });
        t.distance = dist;
        t.moved = true;
      }
      return;
    }
    if (!t.moved && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 5) return;
    t.moved = true;
    setDrag(true);
    if (!v.hasPointerCapture(e.pointerId)) v.setPointerCapture(e.pointerId);
    const dx = old.x - e.clientX,
      dy = old.y - e.clientY,
      now = performance.now(),
      dt = Math.max(8, now - t.at);
    v.scrollLeft += dx;
    v.scrollTop += dy;
    t.vx = (dx * 16) / dt;
    t.vy = (dy * 16) / dt;
    t.at = now;
    look();
  }
  function up(e: PointerEvent<HTMLDivElement>, cancel = false) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) return;
    setDrag(false);
    const t = travel.current;
    if (!t.moved || cancel || performance.now() - t.at > 80 || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    function coast() {
      const v = view.current;
      if (!v) return;
      t.vx *= 0.86;
      t.vy *= 0.86;
      if (Math.abs(t.vx) + Math.abs(t.vy) < 1) return;
      v.scrollLeft += t.vx;
      v.scrollTop += t.vy;
      look();
      frames.current = requestAnimationFrame(coast);
    }
    coast();
  }
  function mark(
    id: LocationId,
    x: number,
    y: number,
    w: number,
    h: number,
    name: string,
    icon: IconName,
    show: boolean,
    extra = "",
  ) {
    return (
      <button
        key={id}
        className={"wm-site " + extra + (entering === id ? " ws-entering" : "")}
        style={{ ...coords(x - w / 2, y - h + 3), width: w, height: h }}
        aria-label={name}
        onClick={() => onSite(id)}
      >
        <span className={"wm-sign " + (labels && show ? "wm-sign-on" : "")}>
          <Glyph size={13} name={icon} />
          {name}
        </span>
      </button>
    );
  }
  function person(x: number, y: number, company: string, face: string, name: string) {
    return (
      <button
        className="wm-person"
        key={"p" + company}
        style={coords(x - 17, y - 43)}
        onClick={() => onPerson(company)}
        aria-label={name + "に話す"}
      >
        <span className="wm-bubble">···</span>
        <img draggable="false" src={"/world/" + face + ".png"} alt="" />
      </button>
    );
  }
  const landscape = scenery(game);
  return (
    <div
      ref={view}
      className={"wm-viewport " + (drag ? "wm-drag" : "")}
      tabIndex={0}
      aria-label="汐灯港の地図。ドラッグか矢印キーで見回す"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(e) => up(e)}
      onPointerCancel={(e) => up(e, true)}
      onPointerLeave={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) pointers.current.delete(e.pointerId);
      }}
      onClickCapture={(e) => {
        if (travel.current.moved && e.detail) {
          e.stopPropagation();
          e.preventDefault();
        }
      }}
      onKeyDown={(e) => {
        const v = view.current;
        if (!v) return;
        const dirs: Record<string, Point> = {
          ArrowLeft: { x: -100, y: 0 },
          ArrowRight: { x: 100, y: 0 },
          ArrowUp: { x: 0, y: -100 },
          ArrowDown: { x: 0, y: 100 },
        };
        const delta = dirs[e.key];
        if (delta) {
          e.preventDefault();
          v.scrollLeft += delta.x;
          v.scrollTop += delta.y;
          look();
        }
      }}
    >
      <div className="wm-extent" ref={size}>
        <div ref={plane} className="wm-plane">
          <img
            className="wm-terrain"
            alt=""
            draggable="false"
            data-stage={landscape.id}
            src={landscape.map}
            fetchPriority="high"
          />
          {plots.map(
            (l, i) =>
              game.companies.some((c) => c.id === l.id) && (
                <img
                  key={l.id}
                  className="wm-building"
                  src={"/world/company-" + (i + 1) + ".webp"}
                  alt=""
                  style={{ left: l.x, top: l.y, width: l.width }}
                />
              ),
          )}
          {mark(
            "bookshop",
            spots.bookshop.x,
            spots.bookshop.y,
            spots.bookshop.width,
            spots.bookshop.height,
            "灯台書房",
            "book",
            true,
          )}
          {mark(
            "studio",
            spots.studio.x,
            spots.studio.y,
            spots.studio.width,
            spots.studio.height,
            game.companies[0]?.name ?? "汐風制作室",
            "office",
            true,
          )}
          {mark(
            "square",
            spots.square.x,
            spots.square.y,
            spots.square.width,
            spots.square.height,
            "時計広場",
            "compass",
            false,
          )}
          {mark("pier", spots.pier.x, spots.pier.y, spots.pier.width, spots.pier.height, "帆船桟橋", "anchor", false)}
          {plots.map((l) => {
            const c = game.companies.find((s) => s.id === l.id);
            return mark(
              l.id,
              l.x,
              l.y,
              l.width,
              c ? 118 : 48,
              c?.name ?? l.name,
              c ? "office" : "plot",
              true,
              c ? "" : "wm-lot",
            );
          })}
          {game.companies.map((c) => {
            const l = plots.find((p) => p.id === c.id);
            return person(l?.worker.x ?? 950, l?.worker.y ?? 580, c.id, c.face, c.agent);
          })}
          {person(615, 600, "bookseller", "seller", "書店員・律")}
          {(landscape.id === "restored" || landscape.id === "mending") &&
            [
              { x: 777, y: 627 },
              { x: 771, y: 636 },
              { x: 782, y: 633 },
            ].map((pt, i) => (
              <i key={i} className="wm-fountain" style={{ ...coords(pt.x, pt.y), animationDelay: i * -0.31 + "s" }} />
            ))}
          {[
            { x: 566, y: 913 },
            { x: 698, y: 944 },
            { x: 277, y: 852 },
            { x: 1180, y: 843 },
            { x: 1261, y: 861 },
          ].map((pt, i) => (
            <i key={i} className="wm-ripple" style={{ ...coords(pt.x, pt.y), animationDelay: i * -0.9 + "s" }} />
          ))}
        </div>
      </div>
    </div>
  );
}
