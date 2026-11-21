import { ResidentId, WorkId } from "@aurora/contracts";
import { expect, it } from "vitest";
import type { StageReaction } from "../../stage/director.ts";
import { mergeStoryReactions } from "./reactions.ts";

it("履歴の閲覧とライブで再到着した閲覧をまとめ、同じ住民の拍手は分ける", () => {
  const view: StageReaction = {
    type: "market.reaction",
    workId: WorkId.parse("10000000-0000-4000-8000-000000000001"),
    residentId: ResidentId.parse("r001"),
    from: "resident",
    name: "AI住民",
    kind: "view",
  };
  const like = { ...view, kind: "like" as const };
  expect(mergeStoryReactions([view], [view, like])).toEqual([view, like]);
});
