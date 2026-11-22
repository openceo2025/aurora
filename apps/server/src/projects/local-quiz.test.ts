import { expect, it } from "vitest";
import { buildLocalQuiz } from "./local-quiz.ts";
import { isSelfContainedPage, pageTitle } from "./page.ts";

it("試用診断は題材ごとに異なる3問を出し、依頼は文字として扱う", () => {
  const weekend = buildLocalQuiz("休日に散歩 <script>");
  const creative = buildLocalQuiz("創作のテーマ");
  expect(pageTitle(weekend)).toBe("午後のよりみち診断");
  expect(pageTitle(creative)).toBe("ひらめきの入口診断");
  expect(weekend).toContain("&lt;script&gt;");
  expect(weekend).toContain("駅前に着いた");
  expect(creative).toContain("白い紙を前に");
  for (const html of [weekend, creative]) {
    expect(isSelfContainedPage(html)).toBe(true);
    expect(html.match(/type="radio"/g)).toHaveLength(9);
  }
});
