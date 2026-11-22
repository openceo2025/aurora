import { expect, it } from "vitest";
import { previewReview } from "./reviews.ts";

it("試用の評を明示し、診断と物語の内容と提案を変える", () => {
  const story = previewReview("雨粒が窓に当たった。灯りが点いた。", false);
  const quiz = previewReview("珈琲診断で選ぶ\n深煎り", true);
  expect(story.source).toBe("local");
  expect(story.good).toContain("雨粒が窓に当たった");
  expect(quiz.good).toContain("珈琲診断");
  expect(quiz.hint).not.toEqual(story.hint);
});
