import { useEffect, useRef } from "react";
import type { Company } from "./game.ts";
import { groundStyle, pathBetween, type Cell, type FloorPlan } from "./interiors.ts";

export function Worker({
  company,
  plan,
  cells,
  paused,
  talk,
}: {
  company: Company;
  plan: FloorPlan;
  cells: readonly Cell[];
  paused: boolean;
  talk: () => void;
}) {
  const node = useRef<HTMLButtonElement>(null);
  const walk = useRef({ position: plan.spawn, last: plan.spawn, route: [] as Cell[] });
  useEffect(() => {
    const actor = node.current;
    if (!actor || !cells.length) return;
    const state = walk.current;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    function paint() {
      if (!actor) return;
      const style = groundStyle(state.position, plan.size);
      actor.style.left = style.left;
      actor.style.top = style.top;
      actor.style.zIndex = String(style.zIndex);
    }
    const free = ([x, y]: Cell) => cells.some(([col, row]) => x === col && y === row);
    if (!free(state.last) || state.route.some((cell) => !free(cell))) {
      const [x, y] = state.position;
      const distance = ([col, row]: Cell) => Math.abs(x - col) + Math.abs(y - row);
      state.last = cells.reduce((nearest, p) => (distance(p) < distance(nearest) ? p : nearest));
      state.position = state.last;
      state.route = [];
    }
    paint();
    const front = () => {
      actor.dataset.pose = "front";
      actor.dataset.direction = "front";
    };
    function run() {
      cancelAnimationFrame(frame);
      front();
      if (!actor || paused || motion.matches || document.hidden) return;
      const element = actor;
      let previous = 0,
        rest = 500,
        stride = 0;
      function tick(now: number) {
        const dt = previous ? Math.min(now - previous, 64) : 0;
        previous = now;
        if (rest > 0) rest -= dt;
        else if (!state.route.length) {
          const choices = cells.filter(([x, y]) => Math.abs(x - state.last[0]) + Math.abs(y - state.last[1]) >= 2);
          const target = choices[Math.floor(Math.random() * choices.length)];
          if (target) state.route = pathBetween(cells, state.last, target);
          if (!state.route.length) rest = 800;
        } else {
          const next = state.route[0]!;
          const [x, y] = state.position;
          const dx = next[0] - x,
            dy = next[1] - y;
          const distance = Math.abs(dx) + Math.abs(dy);
          const step = dt * 0.00165;
          element.dataset.direction = dx ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
          stride += dt;
          element.dataset.pose = Math.floor(stride / 185) % 2 ? "step-b" : "step-a";
          if (distance <= step) {
            state.last = next;
            state.position = next;
            state.route.shift();
            if (!state.route.length) {
              front();
              rest = 700 + Math.random() * 950;
            }
          } else state.position = [x + Math.sign(dx) * step, y + Math.sign(dy) * step];
          paint();
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }
    run();
    motion.addEventListener("change", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [cells, paused, plan]);
  return (
    <button
      ref={node}
      className="ws-walker"
      aria-label={company.agent + "に話す"}
      onClick={talk}
      style={{ ...groundStyle(plan.spawn, plan.size), height: (100 * 1.75) / plan.size[1] + "%" }}
      data-pose="front"
      data-direction="front"
    >
      <i aria-hidden="true" />
      <b aria-hidden="true" style={{ backgroundImage: "url(/world/interiors/" + company.face + ".webp)" }} />
      <span aria-hidden="true">···</span>
    </button>
  );
}
