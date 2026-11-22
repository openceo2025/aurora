import { expect, it } from "vitest";
import { previewReview } from "./reviews.ts";

it("試用の評で品目ごとの提案を返し、動作や見た目は評価していないと明示する", () => {
  const story = previewReview("雨粒が窓に当たった。灯りが点いた。", "story");
  const quiz = previewReview("珈琲診断で選ぶ\n深煎り", "quiz");
  const game = previewReview("部屋に置いた古い手帳に手がかりがある。", "minigame");
  expect(story.source).toBe("local");
  expect(story.good).toContain("雨粒が窓に当たった");
  expect(quiz.good).toContain("珈琲診断");
  expect(quiz.hint).not.toEqual(story.hint);
  expect(game).toMatchObject({ source: "local", notJudged: expect.arrayContaining(["実際の操作と見た目"]) });
  expect(game.good).toContain("古い手帳");
  expect(game.hint).toContain("再挑戦");
});
