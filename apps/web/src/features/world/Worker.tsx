import { useEffect, useRef } from "react";
import type { Company } from "./game.ts";

// The anchor is the spot where both boots meet the floor. Furniture stands outside this aisle.
export function Worker({
  company,
  paused,
  furnished,
  talk,
}: {
  company: Company;
  paused: boolean;
  furnished: boolean;
  talk: () => void;
}) {
  const node = useRef<HTMLButtonElement>(null);
  const position = useRef({ x: 50, y: 78 });
  useEffect(() => {
    const actor = node.current;
    if (!actor) return;
    let frame = 0;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const front = () => {
      actor.dataset.pose = "front";
      actor.dataset.direction = "front";
    };
    function run() {
      if (!actor) return;
      const element = actor;
      cancelAnimationFrame(frame);
      front();
      if (paused || motion.matches || document.hidden) return;
      const point = position.current;
      let targetX = point.x,
        targetY = point.y,
        rest = 650,
        previous = 0,
        stride = 0;
      function tick(now: number) {
        const dt = previous ? Math.min(now - previous, 64) : 0;
        previous = now;
        if (rest > 0) {
          rest -= dt;
          if (rest <= 0) {
            const reach = furnished ? 9 : 23;
            const offset = 4 + Math.random() * (reach - 4);
            targetX = point.x < 50 ? 50 + offset : 50 - offset;
            targetY = furnished ? 75 + Math.random() * 8 : 68 + Math.random() * 19;
          }
        } else {
          const dx = targetX - point.x,
            dy = targetY - point.y;
          const length = Math.hypot(dx, dy / 2.5);
          const step = dt * 0.0038;
          if (length <= step) {
            point.x = targetX;
            point.y = targetY;
            front();
            rest = 650 + Math.random() * 1100;
          } else {
            point.x += (dx * step) / length;
            point.y += (dy * step) / length;
            stride += dt;
            element.dataset.direction = dx >= 0 ? "right" : "left";
            element.dataset.pose = Math.floor(stride / 190) % 2 ? "step-b" : "step-a";
          }
          element.style.left = point.x + "%";
          element.style.top = point.y + "%";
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
  }, [paused, furnished, company.face]);
  return (
    <button
      ref={node}
      className="ws-walker"
      aria-label={company.agent + "に話す"}
      onClick={talk}
      data-pose="front"
      data-direction="front"
    >
      <i aria-hidden="true" />
      <b aria-hidden="true" style={{ backgroundImage: "url(/world/" + company.face + "-walk.webp)" }} />
      <span aria-hidden="true">···</span>
    </button>
  );
}
