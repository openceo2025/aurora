import { describe, expect, it } from "vitest";
import { findPath } from "./pathfinding.ts";
import type { WalkGrid } from "./map.ts";
const grid = (rows: string[]): WalkGrid => ({
  width: rows[0]!.length,
  height: rows.length,
  cells: new Uint8Array(
    rows
      .join("")
      .split("")
      .map((c) => (c === "." ? 1 : 0)),
  ),
});
describe("八方向の道", () => {
  it("空いた対角は最短で歩く", () => {
    expect(findPath(grid(["...", "...", "..."]), { x: 0, y: 0 }, { x: 2, y: 2 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
    ]);
  });
  it("片側の壁でも角を抜けない", () => {
    expect(findPath(grid([".#", ".."]), { x: 0, y: 0 }, { x: 1, y: 1 })).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
    ]);
  });
  it("封じられた対角、壁、場外に道を作らない", () => {
    const map = grid([".#.", "#..", "..."]);
    expect(findPath(map, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
    expect(findPath(map, { x: 0, y: 0 }, { x: -1, y: 0 })).toBeNull();
    expect(findPath(map, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
  });
  it("遠回りした道も、全ての一歩が床を通る", () => {
    const map = grid([".....", ".###.", "...#.", ".#...", "....."]);
    const path = findPath(map, { x: 0, y: 0 }, { x: 4, y: 4 })!;
    expect(path.length).toBeGreaterThan(5);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!,
        b = path[i]!;
      expect(map.cells[b.y * map.width + b.x]).toBe(1);
      if (a.x !== b.x && a.y !== b.y) {
        expect(map.cells[a.y * map.width + b.x]).toBe(1);
        expect(map.cells[b.y * map.width + a.x]).toBe(1);
      }
    }
  });
});
