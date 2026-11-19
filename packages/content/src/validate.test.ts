// わざと壊したデータを、検査が落とすことを確かめる。
import { fileURLToPath } from "node:url";
import { Recipe } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import { ResidentsFile, StudiosFile, readContentRaw, validateContent } from "./index.ts";

const contentDir = fileURLToPath(new URL("../../../content/", import.meta.url));

function cloneRaw() {
  return structuredClone(readContentRaw(contentDir));
}

function errorsOf(raw: ReturnType<typeof cloneRaw>): string[] {
  const result = validateContent(raw);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.errors;
}

describe("わざと壊したデータ", () => {
  it("番号が重なったスタジオを落とす", () => {
    const raw = cloneRaw();
    const studios = StudiosFile.parse(raw.studios);
    const [first, second] = studios.studios;
    if (first === undefined || second === undefined) throw new Error("スタジオが2つありません");
    second.id = first.id;
    const errors = errorsOf({ ...raw, studios });
    expect(errors.join("\n")).toContain("番号が重なっています");
  });

  it("places.json にない会場を指す品目を落とす", () => {
    const raw = cloneRaw();
    const entry = raw.drafts.find((draft) => draft.file === "quiz.json");
    if (entry === undefined) throw new Error("quiz.json がありません");
    const quiz = Recipe.parse(entry.data);
    const drafts = raw.drafts.map((draft) =>
      draft.file === "quiz.json" ? { ...draft, data: { ...quiz, venue: "nowhere" } } : draft,
    );
    const errors = errorsOf({ ...raw, drafts });
    expect(errors.join("\n")).toContain("会場が places.json にありません");
  });

  it("17歳の住民を落とす", () => {
    const raw = cloneRaw();
    const residents = ResidentsFile.parse(raw.residents);
    const first = residents.residents[0];
    if (first === undefined) throw new Error("住民がいません");
    first.age = 17;
    const errors = errorsOf({ ...raw, residents });
    expect(errors.join("\n")).toContain("content/residents.json");
  });
});
