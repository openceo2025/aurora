// content/ のデータを検査する。gate の「データの検査」から呼ばれる。
// 落ちたときは、直す場所が分かるように、すべての不備を並べて終了コード1で終わる。
import { fileURLToPath } from "node:url";
import { loadContent } from "./index.ts";

const contentDir = process.argv[2] ?? fileURLToPath(new URL("../../../content/", import.meta.url));
const result = loadContent(contentDir);

if (!result.ok) {
  console.error(`データの検査で ${result.errors.length} 件の不備があります。`);
  for (const error of result.errors) console.error(`  - ${error}`);
  process.exit(1);
}

const { content } = result;
const counts = [
  ["スタジオ", content.studios.length],
  ["派遣元", content.agencies.length],
  ["場所", content.places.length],
  ["会場", content.venues.length],
  ["住民", content.residents.length],
  ["品物", content.items.length],
  ["節目", content.milestones.length],
  ["品目（本物）", content.recipes.length],
  ["品目（下書き）", content.drafts.length],
  ["値段", Object.keys(content.economy.recipePrices).length],
] as const;
console.log(`データの検査：${counts.map(([name, count]) => `${name} ${count}`).join("、")}`);
