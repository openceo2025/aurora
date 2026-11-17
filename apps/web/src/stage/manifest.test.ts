import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSpriteManifest } from "./manifest.ts";
afterEach(() => vi.unstubAllGlobals());
describe("本物の絵への差し替え", () => {
  it("相対のWebPを一覧の場所から解決し、画像を一括取得しない", async () => {
    const fetcher = vi.fn().mockResolvedValue({
      ok: true,
      url: "https://art.example/assets/looks/nao/manifest.json",
      json: async () => ({
        defaultSprite: "neutral_2",
        sprites: { neutral_2: { "1024": "1024/neutral_2.webp", "2048": "2048/neutral_2.webp" } },
      }),
    });
    vi.stubGlobal("fetch", fetcher);
    const manifest = await loadSpriteManifest("https://art.example/assets/looks/nao/manifest.json");
    expect(manifest.sprites.neutral_2?.["1024"]).toBe("https://art.example/assets/looks/nao/1024/neutral_2.webp");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("通常の絵がない一覧や画像でない場所を拒む", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        url: "https://art.example/manifest.json",
        json: async () => ({ defaultSprite: "neutral_2", sprites: { joy_2: { "1024": "joy.webp" } } }),
      }),
    );
    await expect(loadSpriteManifest("https://art.example/manifest.json")).rejects.toThrow();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ defaultSprite: "neutral_2", sprites: { neutral_2: { "1024": "javascript:alert(1)" } } }),
      }),
    );
    await expect(loadSpriteManifest("https://art.example/manifest.json")).rejects.toThrow();
  });
  it("一覧の取得失敗を成功として返さない", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }));
    await expect(loadSpriteManifest("https://art.example/manifest.json")).rejects.toThrow("読み込めません");
  });
});
