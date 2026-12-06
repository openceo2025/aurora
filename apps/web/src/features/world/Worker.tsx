import { useEffect, useRef } from "react";
import type { Company } from "./game.ts";
import { groundStyle, pathBetween, walkToward, type Cell, type FloorPlan } from "./interiors.ts";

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
        travelled = 0;
      function tick(now: number) {
        const dt = previous ? Math.min(now - previous, 64) : 0;
        previous = now;
        if (rest > 0) rest -= dt;
        else if (!state.route.length) {
          const choices = cells.filter(([x, y]) => Math.abs(x - state.last[0]) + Math.abs(y - state.last[1]) >= 2);
          const target = choices[Math.floor(Math.random() * choices.length)];
          if (target) state.route = pathBetween(cells, state.last, target);
          if (!state.route.length) rest = 800;
          travelled = 0;
        } else {
          // The drawing follows the distance walked, so the feet keep pace with the floor at any frame rate.
          const move = walkToward(state.position, state.route[0]!, travelled, dt);
          travelled = move.travelled;
          element.dataset.direction = move.direction;
          element.dataset.pose = move.pose;
          state.position = move.position;
          if (move.arrived) {
            state.last = move.position;
            state.route.shift();
            if (!state.route.length) {
              front();
              rest = 700 + Math.random() * 950;
            }
          }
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
