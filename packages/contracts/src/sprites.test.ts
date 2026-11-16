import { describe, expect, it } from "vitest";
import { EmotionsFile, Sprite, SpriteCatalogue, SpritesFile } from "./sprites.ts";

const families = { neutral: "ふつう", warm: "あたたかい" };
const emotions = [
  { id: "neutral", family: "neutral", label: "ふつう" },
  { id: "smile", family: "warm", label: "ほほえむ" },
];

function sprite(overrides: Record<string, unknown> = {}) {
  return {
    id: "neutral_2",
    group: "base",
    emotion: "neutral",
    intensity: 2,
    description: "ふつう",
    prompt: "calm, relaxed face",
    ...overrides,
  };
}

describe("Sprite（絵1枚の定義）", () => {
  it("服は default、絆の下限は 0 が既定", () => {
    const parsed = Sprite.parse(sprite());
    expect(parsed.outfit).toBe("default");
    expect(parsed.minBond).toBe(0);
  });

  it("強さは 1〜3 だけ", () => {
    for (const intensity of [1, 2, 3]) expect(Sprite.safeParse(sprite({ intensity })).success).toBe(true);
    for (const intensity of [0, 4, 1.5, "2"]) expect(Sprite.safeParse(sprite({ intensity })).success).toBe(false);
  });

  it("番号は、英小文字で始まる名前だけ", () => {
    expect(Sprite.safeParse(sprite({ id: "Neutral" })).success).toBe(false);
    expect(Sprite.safeParse(sprite({ id: "2_neutral" })).success).toBe(false);
    expect(Sprite.safeParse(sprite({ id: "think_1_chin" })).success).toBe(true);
  });

  it("親密（close）の絵には、状況が要る", () => {
    const close = sprite({ id: "close_pout", group: "close", emotion: "smile", minBond: 4 });
    expect(Sprite.safeParse(close).success).toBe(false);
    expect(Sprite.safeParse({ ...close, situation: "close_pout" }).success).toBe(true);
  });

  it("親密以外の絵は、絆の下限が 0 でなければならない", () => {
    expect(Sprite.safeParse(sprite({ minBond: 2 })).success).toBe(false);
  });

  it("絆の下限は 10 まで", () => {
    const close = sprite({ id: "close_x", group: "close", situation: "close_x" });
    expect(Sprite.safeParse({ ...close, minBond: 10 }).success).toBe(true);
    expect(Sprite.safeParse({ ...close, minBond: 11 }).success).toBe(false);
  });

  it("服は4種類だけ", () => {
    for (const outfit of ["default", "formal", "sport", "off"]) {
      expect(Sprite.safeParse(sprite({ outfit })).success).toBe(true);
    }
    expect(Sprite.safeParse(sprite({ outfit: "swimsuit" })).success).toBe(false);
  });
});

describe("SpriteCatalogue（感情の一覧と絵の一覧）", () => {
  it("正しい目録は通る", () => {
    const result = SpriteCatalogue.safeParse({
      emotions,
      sprites: [sprite(), sprite({ id: "smile_2", emotion: "smile" })],
    });
    expect(result.success).toBe(true);
  });

  it("絵の番号の重複を落とす", () => {
    const result = SpriteCatalogue.safeParse({ emotions, sprites: [sprite(), sprite()] });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("絵の番号が重なっています");
  });

  it("一覧にない感情の絵を落とす", () => {
    const result = SpriteCatalogue.safeParse({ emotions, sprites: [sprite({ emotion: "angry" })] });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("感情の一覧にありません：angry");
  });

  it("感情の番号の重複を落とす", () => {
    const result = SpriteCatalogue.safeParse({ emotions: [...emotions, emotions[0]], sprites: [sprite()] });
    expect(result.success).toBe(false);
  });

  it("空の目録は通らない", () => {
    expect(SpriteCatalogue.safeParse({ emotions, sprites: [] }).success).toBe(false);
    expect(SpritesFile.safeParse({ sprites: [] }).success).toBe(false);
  });
});

describe("EmotionsFile（content/emotions.json）", () => {
  it("仲間の一覧にない仲間を落とす", () => {
    const result = EmotionsFile.safeParse({ families, emotions: [{ id: "angry", family: "sharp", label: "怒る" }] });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("仲間の一覧にありません：sharp");
  });

  it("感情の番号の重複を落とす", () => {
    expect(EmotionsFile.safeParse({ families, emotions: [...emotions, emotions[1]] }).success).toBe(false);
  });

  it("正しいものは通る", () => {
    expect(EmotionsFile.safeParse({ families, emotions }).success).toBe(true);
  });
});
