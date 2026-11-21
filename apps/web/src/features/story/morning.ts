import type { WorkView } from "@aurora/contracts";

type ReportWork = Pick<WorkView, "title" | "state" | "releasedAt" | "residents" | "humans" | "coins">;
const dateInJapan = new Intl.DateTimeFormat("ja-JP", { timeZone: "Asia/Tokyo", dateStyle: "short" });

export function morningStoryReport(work: ReportWork | undefined, serverTime: string) {
  if (work?.state !== "released" || !work.releasedAt) return;
  const yesterday = new Date(Date.parse(serverTime) - 86_400_000);
  if (dateInJapan.format(yesterday) !== dateInJapan.format(new Date(work.releasedAt))) return;
  const { title, residents, humans, coins } = work;
  const reactions = residents.views + residents.likes + residents.buys + humans.views + humans.likes + humans.buys;
  const summary =
    reactions > 0 || coins > 0
      ? `AI住民から閲覧${residents.views}件・拍手${residents.likes}件・購入${residents.buys}件、利用者から閲覧${humans.views}件・拍手${humans.likes}件・購入${humans.buys}件で、${coins}コインです。`
      : "発表した作品には、まだ反応が届いていません。";
  return `おはようございます。昨日の「${title}」です。${summary} 今日は、その続きを一緒に考えてみませんか？`;
}
