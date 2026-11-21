import { ArtifactRef, RecipeStep } from "@aurora/contracts";
import { expect, it } from "vitest";
import { GenerationRequest } from "../gateway/requests.ts";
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

it("長い作品は全文を検査に渡し、上限超過を境界で拒む", async () => {
  const step = RecipeStep.parse({ id: "check", kind: "moderate", label: "検査する" });
  const body = "あ".repeat(20_000) + "終";
  const artifact = ArtifactRef.parse({
    id: "11111111-0000-4000-8000-000000000001",
    kind: "text",
    mime: "text/plain",
    url: "/media/11111111-0000-4000-8000-000000000001",
  });
  const { storage } = createFakePorts();
  await storage.put(artifact.id, Buffer.from(body), artifact.mime);
  const write: StepRecord = {
    stepId: step.id,
    index: 0,
    attempt: 1,
    state: "done",
    input: null,
    result: { artifact },
  };
  const result = await makeStepRequest(project, step, [write], null, null, models, storage);
  expect(result).toMatchObject({ kind: "moderation", request: { text: body, forRelease: true } });
  expect(GenerationRequest.safeParse(result).success).toBe(false);
});
