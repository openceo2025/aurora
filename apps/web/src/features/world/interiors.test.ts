import { describe, expect, it } from "vitest";
import { plots } from "./game.ts";
import { contains, floorCells, interiorFor, interiors, pathBetween, type Footprint, type Cell } from "./interiors.ts";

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
