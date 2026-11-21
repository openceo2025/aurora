import { expect, it } from "vitest";
import { IsoTime } from "@aurora/contracts";
import { morningStoryReport } from "./morning.ts";

const tally = { views: 0, likes: 0, buys: 0 };
const work = {
  title: "雨上がり",
  state: "released" as const,
  releasedAt: IsoTime.parse("2026-11-20T14:59:00.000Z"),
  residents: { ...tally, views: 5 },
  humans: tally,
  coins: 3,
};

it("日本時間の0時を境に、昨日の実績を返す", () => {
  expect(morningStoryReport(work, "2026-11-20T14:59:59.000Z")).toBeUndefined();
  expect(morningStoryReport(work, "2026-11-20T15:00:00.000Z")).toContain("AI住民から閲覧5件");
  expect(morningStoryReport(work, "2026-11-20T15:00:00.000Z")).toContain("3コイン");
  expect(morningStoryReport(work, "2026-11-21T15:00:00.000Z")).toBeUndefined();
});

it("未発表の作品は省き、記録のない反応を作らない", () => {
  expect(morningStoryReport({ ...work, state: "private" }, "2026-11-20T15:00:00.000Z")).toBeUndefined();
  expect(morningStoryReport({ ...work, residents: tally, coins: 0 }, "2026-11-20T15:00:00.000Z")).toContain(
    "まだ反応が届いていません",
  );
});
