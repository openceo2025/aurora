import { describe, expect, it } from "vitest";
import { plots } from "./game.ts";
import {
  contains,
  floorCells,
  halfStride,
  interiorFor,
  interiors,
  pathBetween,
  walkPose,
  walkSpeed,
  walkToward,
  type Cell,
  type Footprint,
} from "./interiors.ts";

describe("港の俯瞰の部屋", () => {
  it("すべての建物に固有の床と、画面内の南の玄関がある", () => {
    const ids = ["studio", ...plots.map((p) => p.id), "bookshop"];
    expect(Object.keys(interiors).sort()).toEqual(ids.sort());
    expect(new Set(ids.map((id) => interiorFor(id).image)).size).toBe(ids.length);
    for (const id of ids) {
      const { size, door, floor } = interiorFor(id);
      expect(contains([0, 0, ...size], door)).toBe(true);
      expect(door[1]).toBeGreaterThan(floor[1] + floor[3] - 1);
    }
    expect(interiorFor("old-office")).toBe(interiors.studio);
  });
  for (const id of ["studio", ...plots.map((p) => p.id)]) {
    it(id + "では全設備の組み合わせで家具を避けて床全体に行ける", () => {
      const plan = interiorFor(id);
      const bases = Object.values(plan.fixtures);
      expect(bases).toHaveLength(3);
      for (let mask = 0; mask < 2 ** bases.length; mask++) {
        const blocks: Footprint[] = bases.filter((_, i) => (mask & (1 << i)) !== 0);
        const cells = floorCells(plan, blocks);
        expect(cells).toContainEqual(plan.spawn);
        expect(cells.length).toBe(plan.floor[2] * plan.floor[3] - blocks.reduce((n, b) => n + b[2] * b[3], 0));
        for (const cell of cells) {
          const path = pathBetween(cells, plan.spawn, cell);
          let previous: Cell = plan.spawn;
          for (const next of path) {
            expect(Math.abs(next[0] - previous[0]) + Math.abs(next[1] - previous[1])).toBe(1);
            expect(blocks.some((b) => contains(b, next))).toBe(false);
            previous = next;
          }
          expect(previous).toEqual(cell);
        }
      }
    });
  }
  it("通れる道がないときは家具を飛び越えない", () => {
    expect(
      pathBetween(
        [
          [0, 0],
          [2, 0],
        ],
        [0, 0],
        [2, 0],
      ),
    ).toEqual([]);
  });
});

// Walks a straight route frame by frame and notes where the drawing changes.
function walkRoute(from: Cell, to: Cell, dt: number) {
  const route = pathBetween(floorCells(interiors.studio, []), from, to);
  let position = from,
    travelled = 0,
    pose = walkPose(0);
  const frames: { x: number; direction: string; pose: string }[] = [];
  const changes: number[] = [];
  while (route.length) {
    const move = walkToward(position, route[0]!, travelled, dt);
    if (move.pose !== pose) changes.push(move.travelled);
    ({ position, travelled, pose } = move);
    frames.push({ x: position[0], direction: move.direction, pose });
    if (move.arrived) route.shift();
  }
  return { frames, changes, travelled };
}

describe("社員の横歩き", () => {
  it("半歩進むごとに、踏み出しとすれ違いの絵を交互に出す", () => {
    expect([0, 0.24, 0.25, 0.49, 0.5, 0.74, 0.75].map(walkPose)).toEqual([
      "step-a",
      "step-a",
      "step-b",
      "step-b",
      "step-a",
      "step-a",
      "step-b",
    ]);
  });
  it("右へは右向き、左へは左向きで、後ろへ戻らずに進む", () => {
    for (const [from, to, direction] of [
      [[2, 10], [9, 10], "right"],
      [[9, 10], [2, 10], "left"],
    ] as const) {
      const { frames } = walkRoute(from, to, 16);
      expect(frames.every((f) => f.direction === direction)).toBe(true);
      const sign = direction === "right" ? 1 : -1;
      let x: number = from[0];
      for (const frame of frames) {
        expect(sign * (frame.x - x)).toBeGreaterThan(0);
        x = frame.x;
      }
      expect(x).toBe(to[0]);
    }
  });
  for (const dt of [8, 16, 33, 64]) {
    it(dt + "ミリ秒ごとの描画でも、絵は進んだ距離に合わせて替わる", () => {
      const { changes, travelled } = walkRoute([2, 10], [9, 10], dt);
      expect(travelled).toBeCloseTo(7, 9);
      expect(changes).toHaveLength(Math.floor(travelled / halfStride));
      changes.forEach((at, i) => {
        const mark = (i + 1) * halfStride;
        expect(at).toBeGreaterThanOrEqual(mark - 1e-9);
        expect(at - mark).toBeLessThanOrEqual(dt * walkSpeed + 1e-9);
      });
    });
  }
});
