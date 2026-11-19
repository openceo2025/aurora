import { walkable, type Point, type WalkGrid } from "./map.ts";
const DX = [0, 1, 1, 1, 0, -1, -1, -1],
  DY = [-1, -1, 0, 1, 1, 1, 0, -1];
const estimate = (x: number, y: number, goal: Point) => {
  const dx = Math.abs(x - goal.x),
    dy = Math.abs(y - goal.y);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
};

/** 8方向A*。斜め移動は両側の直交マスも空いているときだけ許す。呼ぶのは目的地の変更時だけ。 */
export function findPath(grid: WalkGrid, from: Point, to: Point): Point[] | null {
  if (!walkable(grid, from.x, from.y) || !walkable(grid, to.x, to.y)) return null;
  const size = grid.width * grid.height,
    start = from.y * grid.width + from.x,
    goal = to.y * grid.width + to.x;
  const cost = new Float64Array(size).fill(Infinity),
    previous = new Int32Array(size).fill(-1),
    closed = new Uint8Array(size),
    queued = new Uint8Array(size);
  const open: number[] = [start];
  cost[start] = 0;
  queued[start] = 1;
  while (open.length) {
    let best = 0,
      bestScore = Infinity;
    for (let i = 0; i < open.length; i++) {
      const cell = open[i]!,
        score = cost[cell]! + estimate(cell % grid.width, Math.floor(cell / grid.width), to);
      if (score < bestScore) {
        best = i;
        bestScore = score;
      }
    }
    const current = open[best]!;
    open[best] = open[open.length - 1]!;
    open.pop();
    queued[current] = 0;
    if (current === goal) {
      const result: Point[] = [];
      for (let cell = goal; cell !== -1; cell = previous[cell]!)
        result.push({ x: cell % grid.width, y: Math.floor(cell / grid.width) });
      return result.reverse();
    }
    closed[current] = 1;
    const x = current % grid.width,
      y = Math.floor(current / grid.width);
    for (let direction = 0; direction < 8; direction++) {
      const dx = DX[direction]!,
        dy = DY[direction]!,
        nx = x + dx,
        ny = y + dy;
      if (
        !walkable(grid, nx, ny) ||
        (dx !== 0 && dy !== 0 && (!walkable(grid, x + dx, y) || !walkable(grid, x, y + dy)))
      )
        continue;
      const next = ny * grid.width + nx;
      if (closed[next]) continue;
      const nextCost = cost[current]! + (dx && dy ? Math.SQRT2 : 1);
      if (nextCost >= cost[next]!) continue;
      cost[next] = nextCost;
      previous[next] = current;
      if (!queued[next]) {
        open.push(next);
        queued[next] = 1;
      }
    }
  }
  return null;
}
