import { Recipe, StepId } from "@aurora/contracts";
import { expect, it } from "vitest";
import { planWorkflow, validateRecipe } from "./index.ts";

const recipe = Recipe.parse({
  id: "frames",
  name: "絵",
  blurb: "",
  cluster: "picture",
  viewer: "image_set",
  requires: ["image"],
  venue: "gallery",
  weight: "small",
  estimatedSeconds: 80,
  fronts: ["ceo"],
  steps: [
    { id: "plan", kind: "plan", label: "構想" },
    { id: "pictures", kind: "image", label: "絵", fanOut: "pages" },
    { id: "write", kind: "write", label: "文章", after: ["plan"] },
    { id: "join", kind: "assemble", label: "組み立て", after: ["pictures", "write"] },
  ],
  question: { after: "plan", prompt: "どうしますか？" },
});

it("質問を挟んで、同じ構想から独立する段と配列の段を並行に出す", () => {
  validateRecipe(recipe);
  const plan = { stepId: StepId.parse("plan"), index: 0, done: true, data: { pages: ["A", "B"] } };
  expect(planWorkflow(recipe, [], false).ready.map(({ step }) => step.id)).toEqual(["plan"]);
  expect(planWorkflow(recipe, [plan], false)).toMatchObject({ ask: true, ready: [] });
  expect(planWorkflow(recipe, [plan], true).ready.map(({ step, index, item }) => [step.id, index, item])).toEqual([
    ["pictures", 0, "A"],
    ["pictures", 1, "B"],
    ["write", 0, undefined],
  ]);
  const picture = (index: number) => ({ stepId: StepId.parse("pictures"), index, done: true });
  const write = { stepId: StepId.parse("write"), index: 0, done: true };
  expect(planWorkflow(recipe, [plan, picture(0), write], true).ready.map(({ index }) => index)).toEqual([1]);
  expect(planWorkflow(recipe, [plan, picture(0), picture(1), write], true).ready.map(({ step }) => step.id)).toEqual([
    "join",
  ]);
});

it("循環や存在しない段を品目の読込時に断る", () => {
  const invalid = (after: string) =>
    Recipe.parse({
      ...recipe,
      steps: [{ id: "plan", kind: "plan", label: "構想", after: [after] }],
    });
  expect(() => validateRecipe(invalid("plan"))).toThrow("循環");
  expect(() => validateRecipe(invalid("missing"))).toThrow("見つかりません");
});
