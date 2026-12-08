import { RecipeStep } from "@aurora/contracts";
import { expect, it } from "vitest";
import { createFakePorts } from "../providers/fakes.ts";
import { makeStepRequest } from "./generate.ts";
import type { StepRecord } from "./records.ts";

const project = { brief: "雨上がりの駅" };
const models = { text: "text", image: "image" };

it("長い構想があっても有効なJSONで利用者の言葉と選択を渡す", async () => {
  const step = RecipeStep.parse({ id: "write", kind: "write", primitive: "text", label: "本文を書く" });
  const plan: StepRecord = {
    stepId: step.id,
    index: 0,
    attempt: 1,
    state: "done",
    input: null,
    result: { data: { plan: '構想"'.repeat(7000) } },
  };
  const { storage } = createFakePorts();
  const result = await makeStepRequest(project, step, [plan], null, "surprise", models, storage);
  if (result.kind !== "text") throw new Error("本文の依頼がありません。");
  const content = result.request.messages[0]?.content;
  expect(typeof content).toBe("string");
  expect(String(content).length).toBeLessThanOrEqual(12_000);
  expect(JSON.parse(String(content))).toMatchObject({
    brief: project.brief,
    choice: "surprise",
    excerpt: expect.any(String),
  });
});

it("検査の段からは、生成の依頼を作らない。手元で通す（T-095）", async () => {
  const step = RecipeStep.parse({ id: "check", kind: "moderate", label: "検査する" });
  const { storage } = createFakePorts();
  await expect(makeStepRequest(project, step, [], null, null, models, storage)).rejects.toThrow(
    "検査の段は手元で通します。",
  );
});
