import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseResolution, SpriteLoader, spriteSource } from "./assets.ts";
import { demoActors } from "./placeholder-art.ts";
afterEach(() => vi.unstubAllGlobals());
describe("立ち絵の読み込み", () => {
  it("画面の高さと密度で1024か2048を選び、省データでは1024にする", () => {
    expect(chooseResolution(640, 1)).toBe("1024");
    expect(chooseResolution(932, 3)).toBe("2048");
    expect(chooseResolution(932, 3, true)).toBe("1024");
  });
  it("持っていない番号とmanifestにない番号は普通の絵へ戻す", () => {
    const actor = demoActors[0]!;
    expect(spriteSource(actor, "not_owned", "2048")).toMatchObject({ id: "neutral_2", fallback: true });
    const limited = { ...actor, look: { ...actor.look, sprites: actor.look.sprites.filter((id) => id !== "joy_2") } };
    expect(spriteSource(limited, "joy_2", "1024").id).toBe("neutral_2");
    expect(spriteSource(actor, "joy_2", "1024").fallback).toBe(false);
  });
  it("先読みは最大4枚で、失敗の再読込もできる", async () => {
    const requests: string[] = [];
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(value: string) {
        requests.push(value);
        queueMicrotask(() => (value === "bad" ? this.onerror?.() : this.onload?.()));
      }
    }
    vi.stubGlobal("Image", FakeImage);
    const loader = new SpriteLoader();
    loader.preload(Array.from({ length: 150 }, (_, i) => `image-${i}`));
    await Promise.resolve();
    expect(requests).toHaveLength(4);
    await loader.load("image-0");
    expect(requests).toHaveLength(4);
    await expect(loader.load("bad")).rejects.toThrow();
    await expect(loader.load("bad")).rejects.toThrow();
    expect(requests.filter((x) => x === "bad")).toHaveLength(2);
  });
});
