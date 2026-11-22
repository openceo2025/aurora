import type { Look } from "@aurora/contracts";

export interface SpriteSources {
  "1024": string;
  "2048"?: string;
}
export interface SpriteManifest {
  defaultSprite: string;
  sprites: Readonly<Record<string, SpriteSources>>;
}
export interface StageActor {
  id: string;
  name: string;
  look: Pick<Look, "id" | "sprites" | "themeColor" | "artDir">;
  manifest: SpriteManifest;
  blink?: boolean;
}

export function chooseResolution(height: number, density: number, saveData = false): "1024" | "2048" {
  return !saveData && height * Math.min(2, Math.max(1, density)) > 1024 ? "2048" : "1024";
}
export function spriteSource(actor: StageActor, requested: string, resolution: "1024" | "2048") {
  const owned = actor.look.sprites.some((id) => id === requested);
  const resolved = owned && actor.manifest.sprites[requested] ? requested : actor.manifest.defaultSprite;
  const source = actor.manifest.sprites[resolved];
  if (!source) throw new Error("ふつうの立ち絵がmanifestに必要です。");
  return { id: resolved, url: source[resolution] ?? source["1024"], fallback: resolved !== requested };
}

/** Imageを作るのは現在と次の数枚だけ。失敗したものは再読込できる。 */
export class SpriteLoader {
  private cache = new Map<string, Promise<string>>();
  load(url: string) {
    const found = this.cache.get(url);
    if (found) return found;
    const pending = new Promise<string>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(url);
      image.onerror = () => {
        this.cache.delete(url);
        reject(new Error("image_unavailable"));
      };
      image.src = url;
    });
    this.cache.set(url, pending);
    if (this.cache.size > 8) this.cache.delete(this.cache.keys().next().value!);
    return pending;
  }
  preload(urls: readonly string[]) {
    for (const url of urls.slice(0, 4)) void this.load(url).catch(() => undefined);
  }
}
export type SpriteReader = Pick<SpriteLoader, "load" | "preload">;
