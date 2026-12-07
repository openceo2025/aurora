import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// 2026-12-07のオーナー決定：作ったものを本に見立てない。港の街の画面に本の言葉を出さない。
const folder = path.dirname(fileURLToPath(import.meta.url));
const bookWords = /刊行|書房|書店|原稿|製本|装丁|印刷|本棚|一冊|小冊子|謎解き|絵札|旧稿/u;

/** 画面に出る文字だけを見るため、注釈と、古い記録を読むための形式名の行を除く。 */
function visibleSource(file: string) {
  return readFileSync(path.join(folder, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .filter((line) => !line.includes('z.enum(["小冊子", "謎解き", "絵札"])'))
    .join("\n");
}

describe("港の街の言葉", () => {
  const files = readdirSync(folder).filter((name) => /\.(ts|tsx)$/u.test(name) && !/\.(test|spec)\.ts$/u.test(name));

  it("街の部品を調べている", () => {
    expect(files).toEqual(expect.arrayContaining(["Harbour.tsx", "Panels.tsx", "Room.tsx", "game.ts", "Island.tsx"]));
  });

  it.each(files)("%s に本の言葉が出ない", (file) => {
    const found = visibleSource(file)
      .split("\n")
      .filter((line) => bookWords.test(line));
    expect(found).toEqual([]);
  });
});
