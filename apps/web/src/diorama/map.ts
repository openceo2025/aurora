import { z } from "zod";
import type { Activity } from "@aurora/contracts";

export const StationKind = z.enum([
  "desk",
  "art",
  "booth",
  "recording",
  "meeting",
  "editing",
  "kitchen",
  "window",
  "entry",
]);
export type StationKind = z.infer<typeof StationKind>;
export const Facing = z.enum(["n", "e", "s", "w"]);
export type Facing = z.infer<typeof Facing>;
const coordinate = z.number().int().nonnegative();
const Point = z.object({ x: coordinate, y: coordinate });
export type Point = z.infer<typeof Point>;
const OfficeShape = z.object({
  tileSize: z.literal(32),
  width: z.number().int().min(8).max(64),
  height: z.number().int().min(8).max(64),
  floor: z
    .array(
      z
        .string()
        .regex(/^[.#]+$/)
        .max(64),
    )
    .max(64),
  avatar: Point,
  furniture: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        frame: z.string().min(1).max(120),
        foreground: z.string().optional(),
        x: coordinate,
        y: coordinate,
        w: z.number().int().min(1).max(64),
        h: z.number().int().min(1).max(64),
        collision: z.enum(["solid", "rim", "none"]),
        behind: z.boolean().default(false),
      }),
    )
    .max(256),
  stations: z
    .array(z.object({ id: z.string().min(1).max(80), kind: StationKind, x: coordinate, y: coordinate, facing: Facing }))
    .max(128),
});
export type OfficeDefinition = z.infer<typeof OfficeShape>;
export interface WalkGrid {
  width: number;
  height: number;
  cells: Uint8Array;
}
export function walkable(grid: WalkGrid, x: number, y: number) {
  return x >= 0 && y >= 0 && x < grid.width && y < grid.height && grid.cells[y * grid.width + x] === 1;
}
export function gridFromOffice(office: OfficeDefinition): WalkGrid {
  const cells = new Uint8Array(office.width * office.height);
  for (let y = 0; y < office.height; y++)
    for (let x = 0; x < office.width; x++) cells[y * office.width + x] = office.floor[y]?.[x] === "." ? 1 : 0;
  for (const item of office.furniture) {
    if (item.collision === "none") continue;
    for (let y = 0; y < item.h; y++)
      for (let x = 0; x < item.w; x++) {
        const blocked =
          item.collision === "solid" ||
          y === 0 ||
          x === 0 ||
          x === item.w - 1 ||
          (y === item.h - 1 && x !== Math.floor(item.w / 2));
        if (blocked && item.x + x < office.width && item.y + y < office.height)
          cells[(item.y + y) * office.width + item.x + x] = 0;
      }
  }
  return { width: office.width, height: office.height, cells };
}
export const OfficeDefinition = OfficeShape.superRefine((office, context) => {
  if (office.floor.length !== office.height || office.floor.some((row) => row.length !== office.width))
    context.addIssue({ code: "custom", message: "床の行と列を事務所の大きさに揃えてください。" });
  const grid = gridFromOffice(office);
  const ids = new Set<string>();
  for (const item of [...office.furniture, ...office.stations]) {
    if (ids.has(item.id)) context.addIssue({ code: "custom", message: `番号が重なっています：${item.id}` });
    ids.add(item.id);
    if (
      item.x >= office.width ||
      item.y >= office.height ||
      ("w" in item && (item.x + item.w > office.width || item.y + item.h > office.height))
    )
      context.addIssue({ code: "custom", message: `事務所の外にあります：${item.id}` });
  }
  if (!walkable(grid, office.avatar.x, office.avatar.y))
    context.addIssue({ code: "custom", message: "分身の出発点には歩ける床が必要です。" });
  for (const station of office.stations)
    if (!walkable(grid, station.x, station.y))
      context.addIssue({ code: "custom", message: `持ち場に歩けません：${station.id}` });
  for (const kind of StationKind.options)
    if (!office.stations.some((station) => station.kind === kind))
      context.addIssue({ code: "custom", message: `持ち場が足りません：${kind}` });
});

/** nullはその場での動き。待機三種だけは別途、休憩先を選べる。 */
export const ACTIVITY_STATION: Readonly<Record<Activity, StationKind | null>> = {
  idle: null,
  waiting: null,
  resting: null,
  talking: null,
  thinking: "desk",
  writing: "desk",
  coding: "desk",
  drawing: "art",
  composing: "booth",
  recording: "recording",
  editing: "editing",
  meeting: "meeting",
  reviewing: "desk",
  celebrating: "entry",
  troubled: null,
};
export function canWander(activity: Activity) {
  return activity === "idle" || activity === "waiting" || activity === "resting";
}
