import { Assets, Spritesheet, type Texture } from "pixi.js";
import { z } from "zod";
import rawPeople from "./assets/people.json";
import rawTiles from "./assets/tiles.json";

const rect = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
});
export const AtlasData = z
  .object({
    frames: z.record(
      z.string(),
      z.object({
        frame: rect,
        rotated: z.literal(false),
        trimmed: z.literal(false),
        spriteSourceSize: rect,
        sourceSize: z.object({ w: z.number().int().positive(), h: z.number().int().positive() }),
      }),
    ),
    animations: z.record(z.string(), z.array(z.string()).min(1)).default({}),
    meta: z.object({ image: z.string().regex(/^[\w.-]+\.(svg|png|webp)$/), scale: z.literal("1") }),
  })
  .superRefine((data, ctx) => {
    for (const frames of Object.values(data.animations))
      for (const frame of frames)
        if (!data.frames[frame]) ctx.addIssue({ code: "custom", message: `絵がありません：${frame}` });
  });
const urls = import.meta.glob<string>("./assets/*.{svg,png,webp}", { eager: true, query: "?url", import: "default" });
export interface OfficeArt {
  people: Spritesheet;
  tiles: Spritesheet;
}
let pending: Promise<OfficeArt> | undefined;
async function sheet(input: unknown) {
  const data = AtlasData.parse(input),
    url = urls[`./assets/${data.meta.image}`];
  if (!url) throw new Error(`絵の束がありません：${data.meta.image}`);
  const texture = await Assets.load<Texture>(url);
  texture.source.scaleMode = "nearest";
  const atlas = new Spritesheet({ texture, data });
  await atlas.parse();
  return atlas;
}
/** 画面を出入りしても同じ二枚を共有。各画面のdestroyで共有textureを壊さない。 */
export function loadOfficeArt() {
  pending ??= Promise.all([sheet(rawPeople), sheet(rawTiles)])
    .then(([people, tiles]) => ({ people, tiles }))
    .catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
  return pending;
}
