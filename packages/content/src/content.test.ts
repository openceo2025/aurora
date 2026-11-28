// content/ の実データが、決まりどおりに作られているかを確かめる。
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DRAFT_RECIPE_IDS, TASTE_TAGS, loadContent } from "./index.ts";

const contentDir = fileURLToPath(new URL("../../../content/", import.meta.url));

function load() {
  const result = loadContent(contentDir);
  if (!result.ok) throw new Error(`データの検査に落ちました:\n${result.errors.join("\n")}`);
  return result.content;
}

describe("content/ のデータ", () => {
  it("すべてのファイルが検査を通る", () => {
    const result = loadContent(contentDir);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("数が文書どおり", () => {
    const content = load();
    expect(content.studios).toHaveLength(6);
    expect(content.agencies).toHaveLength(9);
    expect(content.places).toHaveLength(13);
    expect(content.venues).toHaveLength(7);
    expect(content.residents).toHaveLength(200);
    expect(content.items).toHaveLength(51);
    expect(content.milestones).toHaveLength(20);
    expect(content.recipes.map(({ id }) => id).sort()).toEqual([
      "adv_game",
      "adv_story",
      "adv_web",
      "illust",
      "minigame",
      "quiz",
      "story",
    ]);
    expect(content.drafts).toHaveLength(14);
  });

  it("6つの力に1つずつスタジオがある", () => {
    const content = load();
    expect(new Set(content.studios.map((studio) => studio.primitive))).toEqual(
      new Set(["text", "code", "image", "music", "voice", "video"]),
    );
  });

  it("標準の頭脳が1つ、上位の頭脳が8つある", () => {
    const content = load();
    expect(content.agencies.filter((agency) => agency.tier === "house")).toHaveLength(1);
    expect(content.agencies.filter((agency) => agency.tier === "premium")).toHaveLength(8);
  });

  it("会場にゲームセンターとギャラリーがある", () => {
    const content = load();
    expect(content.venues).toContain("arcade");
    expect(content.venues).toContain("gallery");
  });

  it("診断とイラストの下書きの会場が、見本品目とそろっている", () => {
    const content = load();
    const byId = new Map<string, (typeof content.drafts)[number]>();
    for (const recipe of content.drafts) byId.set(recipe.id, recipe);
    expect(byId.get("quiz")?.venue).toBe("arcade");
    expect(byId.get("illust")?.venue).toBe("gallery");
    const real = new Map<string, (typeof content.recipes)[number]>();
    for (const recipe of content.recipes) real.set(recipe.id, recipe);
    expect(real.get("quiz")?.venue).toBe("arcade");
    expect(real.get("illust")?.venue).toBe("gallery");
  });

  it("15品目の下書きがすべてあり、小さい品目だけ最初の5分に使える", () => {
    const content = load();
    expect(new Set(content.drafts.map((recipe) => recipe.id))).toEqual(new Set(DRAFT_RECIPE_IDS));
    for (const recipe of content.drafts) {
      if (recipe.weight === "small") {
        expect(recipe.estimatedSeconds).toBeLessThanOrEqual(90);
        expect(recipe.firstSession).toBe(true);
      } else {
        expect(recipe.firstSession).toBe(false);
      }
    }
  });

  it("住民の名前と口調が重ならず、年齢が18〜79にばらける", () => {
    const content = load();
    expect(new Set(content.residents.map((resident) => resident.name)).size).toBe(200);
    expect(new Set(content.residents.map((resident) => resident.voice)).size).toBe(200);
    const ages = content.residents.map((resident) => resident.age);
    expect(Math.min(...ages)).toBe(18);
    expect(Math.max(...ages)).toBe(79);
    expect(new Set(ages).size).toBe(62);
  });

  it("住民の好みの札は、どの札も10〜60人に収まる", () => {
    const content = load();
    const counts = new Map<string, number>(TASTE_TAGS.map((tag): [string, number] => [tag, 0]));
    for (const resident of content.residents) {
      const tags = Object.keys(resident.tastes);
      expect(tags.length).toBeGreaterThanOrEqual(3);
      expect(tags.length).toBeLessThanOrEqual(6);
      for (const tag of tags) {
        expect(counts.has(tag)).toBe(true);
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    for (const tag of TASTE_TAGS) {
      const count = counts.get(tag) ?? 0;
      expect(count).toBeGreaterThanOrEqual(10);
      expect(count).toBeLessThanOrEqual(60);
    }
  });

  it("品物の数と、6つの技能がそろっている", () => {
    const content = load();
    const ofKind = (kind: string) => content.items.filter((item) => item.kind === kind).length;
    expect(ofKind("furniture")).toBe(20);
    expect(ofKind("outfit")).toBe(10);
    expect(ofKind("prop")).toBe(10);
    expect(ofKind("resource")).toBe(5);
    expect(ofKind("skill")).toBe(6);
    expect(new Set(content.items.filter((item) => item.kind === "skill").map((item) => item.primitive))).toEqual(
      new Set(["text", "code", "image", "music", "voice", "video"]),
    );
  });

  it("入口ごとの節目が10ずつある", () => {
    const content = load();
    for (const front of ["oshi", "ceo"] as const) {
      const milestones = content.milestones.filter((milestone) => milestone.front === front);
      expect(milestones).toHaveLength(10);
      for (const milestone of milestones) {
        expect(milestone.coins).toBeGreaterThanOrEqual(100);
        expect(milestone.coins).toBeLessThanOrEqual(500);
      }
    }
  });

  it("エネルギーの数字が文書どおり", () => {
    const content = load();
    const economy = content.economy;
    expect(economy.milliYenPerUsd).toBe(150000);
    expect(economy.markupPermille).toBe(2500);
    expect(economy.free.giftMilliEnergy).toBe(60000);
    expect(economy.free.dailyMilliEnergy).toBe(10000);
    expect(economy.free.capMilliEnergy).toBe(30000);
    expect(economy.plans.map((plan) => plan.monthlyMilliEnergy)).toEqual([0, 1000000, 3300000, 12000000]);
    expect(economy.plans.map((plan) => plan.talksPerDay)).toEqual([60, 300, 1000, 1000]);
    expect(economy.topups.map((topup) => [topup.priceYen, topup.milliEnergy])).toEqual([
      [500, 500000],
      [1500, 1600000],
      [5000, 5600000],
    ]);
    expect(economy.voicedLineMilliEnergy).toBe(500);
    expect(economy.stillMilliEnergy).toBe(10000);
    expect(economy.caps).toEqual({ globalDailyCost: 20000000, monthlySpendYen: 10000 });
    expect(economy.coins.dailyVisit).toBe(20);
    expect(economy.coins.plazaSharePermille).toBe(700);
    expect(economy.coins.marketRange).toEqual({
      small: { min: 80, max: 200 },
      medium: { min: 150, max: 500 },
      large: { min: 300, max: 1200 },
    });
  });

  it("すべての品目に値段がある", () => {
    const content = load();
    const ids = new Set([...content.recipes, ...content.drafts].map((recipe) => recipe.id));
    for (const id of ids) expect(content.economy.recipePrices[id]).toBeDefined();
  });
});
