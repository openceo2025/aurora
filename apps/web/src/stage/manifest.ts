import { z } from "zod";
import { SpriteId } from "@aurora/contracts";
import type { SpriteManifest } from "./assets.ts";
export const SpriteManifestData = z
  .object({
    defaultSprite: SpriteId,
    sprites: z.record(
      z.string().regex(/^[a-z][a-z0-9_]{0,47}$/),
      z.object({ "1024": z.string().min(1), "2048": z.string().min(1).optional() }),
    ),
  })
  .superRefine((data, ctx) => {
    if (!Object.hasOwn(data.sprites, data.defaultSprite))
      ctx.addIssue({ code: "custom", message: "ふつうの絵が一覧に必要です。" });
  });
const imageUrl = (path: string, base: string) => {
  const url = new URL(path, base);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("絵はHTTPまたはHTTPSの場所を指定してください。");
  return url.href;
};
/** JSONと画像を置き換えれば、そのまま本物の絵を出せる。画像自体は先読みしない。 */
export async function loadSpriteManifest(path: string, signal?: AbortSignal): Promise<SpriteManifest> {
  const url = imageUrl(path, location.href),
    response = await fetch(url, { signal });
  if (!response.ok) throw new Error("絵の一覧を読み込めませんでした。");
  const data = SpriteManifestData.parse(await response.json());
  const base = response.url || url;
  return {
    defaultSprite: data.defaultSprite,
    sprites: Object.fromEntries(
      Object.entries(data.sprites).map(([id, source]) => [
        id,
        {
          "1024": imageUrl(source["1024"], base),
          ...(source["2048"] ? { "2048": imageUrl(source["2048"], base) } : {}),
        },
      ]),
    ),
  };
}
