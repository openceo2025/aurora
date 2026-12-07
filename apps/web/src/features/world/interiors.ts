// Map coordinates start at the north-west corner. One unit is one square floor tile.
export type Cell = readonly [x: number, y: number];
export type Footprint = readonly [x: number, y: number, width: number, depth: number];
export type Fixture = "desk" | "shelf" | "scope";
export type FloorPlan = {
  image: string;
  description: string;
  size: Cell;
  floor: Footprint;
  door: Cell;
  spawn: Cell;
  fixtures: Partial<Record<Fixture, Footprint>>;
  /** ギャラリーの展示棚、受付、律の立つ場所。 */
  gallery?: { shelves: Footprint; counter: Footprint; keeper: Cell };
};

const roomGrid: Cell = [12, 16];
export const interiors = {
  studio: {
    image: "/world/interiors/studio.webp",
    description: "海を望む三連窓と蜂蜜色の板床の制作室",
    size: roomGrid,
    floor: [2, 6, 8, 7],
    door: [5.5, 14],
    spawn: [6, 10],
    fixtures: { desk: [2, 9, 2, 2], shelf: [2, 6, 2, 2], scope: [8, 6, 2, 2] },
  },
  west: {
    image: "/world/interiors/west.webp",
    description: "運河に面した煉瓦のアーチ窓と寄木の仕事部屋",
    size: roomGrid,
    floor: [2, 5, 9, 8],
    door: [5.5, 14],
    spawn: [5, 9],
    fixtures: { desk: [7, 9, 2, 2], shelf: [2, 6, 2, 2], scope: [8, 5, 2, 2] },
  },
  quay: {
    image: "/world/interiors/quay.webp",
    description: "丸窓の下に大きな羅針盤を描いた波止場の図案室",
    size: roomGrid,
    floor: [2, 5, 8, 8],
    door: [5.5, 14],
    spawn: [6, 9],
    fixtures: { desk: [2, 10, 2, 2], shelf: [8, 9, 2, 2], scope: [2, 5, 2, 2] },
  },
  hill: {
    image: "/world/interiors/hill.webp",
    description: "丘の森に囲まれた石造りの工房。床には金色の星図",
    size: roomGrid,
    floor: [2, 5, 8, 7],
    door: [5.5, 13.5],
    spawn: [5, 9],
    fixtures: { desk: [8, 9, 2, 2], shelf: [2, 7, 2, 2], scope: [8, 5, 2, 2] },
  },
  gallery: {
    image: "/world/interiors/bookshop.webp",
    description: "赤い絨毯の西に展示棚、東に受付がある灯台ギャラリー",
    size: roomGrid,
    floor: [2, 6, 8, 7],
    door: [5.5, 14],
    spawn: [6, 10],
    fixtures: {},
    gallery: { shelves: [1, 5, 2, 5], counter: [8, 5, 3, 3], keeper: [9, 9] },
  },
} satisfies Record<string, FloorPlan>;

export type InteriorId = keyof typeof interiors;

export function isInterior(id: string | null): id is InteriorId {
  return id !== null && Object.hasOwn(interiors, id);
}

export function interiorFor(id: string): FloorPlan {
  return isInterior(id) ? interiors[id] : interiors.studio;
}

export const fixtureArt: Record<Fixture, { name: string; image: string; height: number }> = {
  desk: { name: "机", image: "/world/interiors/desk.webp", height: 2.65 },
  shelf: { name: "資料棚", image: "/world/interiors/shelf.webp", height: 2.75 },
  scope: { name: "望遠鏡", image: "/world/interiors/scope.webp", height: 2.55 },
};

export function contains([x, y, width, depth]: Footprint, [cx, cy]: Cell) {
  return cx >= x && cy >= y && cx < x + width && cy < y + depth;
}

export function floorCells(plan: FloorPlan, blocks: readonly Footprint[]): Cell[] {
  const [x, y, width, depth] = plan.floor;
  const result: Cell[] = [];
  for (let row = y; row < y + depth; row++) {
    for (let col = x; col < x + width; col++) {
      const cell: Cell = [col, row];
      if (!blocks.some((block) => contains(block, cell))) result.push(cell);
    }
  }
  return result;
}

export function pathBetween(cells: readonly Cell[], from: Cell, to: Cell): Cell[] {
  const key = ([x, y]: Cell) => x + "," + y;
  const available = new Set(cells.map(key));
  const queue: Cell[] = [from];
  const previous = new Map<string, Cell | null>([[key(from), null]]);
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]!;
    if (key(current) === key(to)) {
      const path: Cell[] = [];
      let step: Cell | null = current;
      while (step && previous.get(key(step))) {
        path.push(step);
        step = previous.get(key(step)) ?? null;
      }
      return path.reverse();
    }
    const [x, y] = current;
    const neighbors: Cell[] = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];
    for (const next of neighbors) {
      const id = key(next);
      if (available.has(id) && !previous.has(id)) {
        previous.set(id, current);
        queue.push(next);
      }
    }
  }
  return [];
}

// Walkers cross the floor in tiles per millisecond. The sprite is 1.75 tiles tall, so a half
// stride of the side-walk drawings is about a quarter tile: advancing one drawing per half stride
// keeps the planted boot on the same floorboard instead of sliding.
export const walkSpeed = 0.00165;
export const halfStride = 0.25;
export type Heading = "right" | "left" | "down" | "up";
export type WalkPose = "step-a" | "step-b";

export function heading(dx: number, dy: number): Heading {
  return dx ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
}

export function walkPose(travelled: number): WalkPose {
  return Math.floor(travelled / halfStride) % 2 ? "step-b" : "step-a";
}

// One frame of walking toward the next cell of a route. `travelled` counts tiles since the walk began.
export function walkToward([x, y]: Cell, next: Cell, travelled: number, dt: number) {
  const dx = next[0] - x,
    dy = next[1] - y;
  const remaining = Math.abs(dx) + Math.abs(dy);
  const step = dt * walkSpeed;
  const arrived = remaining <= step;
  const moved = travelled + (arrived ? remaining : step);
  const position: Cell = arrived ? next : [x + Math.sign(dx) * step, y + Math.sign(dy) * step];
  return { position, arrived, direction: heading(dx, dy), pose: walkPose(moved), travelled: moved };
}

// Actors and scenery use their feet for both screen position and drawing order.
export function groundStyle([x, y]: Cell, [cols, rows]: Cell) {
  return { left: (100 * (x + 0.5)) / cols + "%", top: (100 * (y + 0.5)) / rows + "%", zIndex: 10 + Math.round(y * 10) };
}
