/// <reference types="node" />
// @vitest-environment node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Linter } from "eslint";
import plugin, { auditCss } from "./token-lint.mjs";
const directory = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(directory, "tokens/index.css"), "utf8");
const styles = readFileSync(join(directory, "ui.css"), "utf8");
function luminance(hex: string) {
  const rgb = hex.match(/[\da-f]{2}/g)?.map((v) => Number.parseInt(v, 16) / 255) ?? [];
  return rgb.reduce(
    (sum, c, i) => sum + (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * [0.2126, 0.7152, 0.0722][i]!,
    0,
  );
}
describe("決めた値", () => {
  for (const theme of ["oshi", "ceo"]) {
    it(`${theme}の全ての文字色と使用面が4.5:1以上`, () => {
      const block = css.split(`[data-theme="${theme}"]`)[1]?.split("}")[0] ?? "";
      const colors = Object.fromEntries(
        [...block.matchAll(/--ui-([\w-]+):\s*(#[\da-f]{6})\s*;/g)].map((m) => [m[1], m[2]!]),
      );
      for (const [fg, bg] of [
        ["ink", "bg"],
        ["ink", "panel"],
        ["ink", "wash"],
        ["muted", "bg"],
        ["muted", "panel"],
        ["muted", "wash"],
        ["accent", "bg"],
        ["accent", "panel"],
        ["on-accent", "accent"],
        ["warning", "warning-bg"],
      ]) {
        expect(colors[fg!], fg).toBeTruthy();
        const a = luminance(colors[fg!]!),
          b = luminance(colors[bg!]!);
        expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), `${fg}/${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
  it("CSSの直書きはESLint processorから実際に拒否される", () => {
    const linter = new Linter();
    const config = [
      {
        files: ["**/*.css"],
        plugins: { tokens: plugin },
        processor: "tokens/css",
        rules: { "tokens/css-tokens": "error" },
      },
    ] satisfies Linter.Config[];
    const messages = linter.verify(
      ".bad{ color: #fff; font-size:14px; border-radius:12px; transition:opacity .2s; line-height:1.5; font-weight:500; letter-spacing:.1em; }",
      config,
      { filename: "bad.css" },
    );
    expect(messages.filter((m) => m.ruleId === "tokens/css-tokens")).toHaveLength(7);
    expect(auditCss(".ok{color:var(--ui-ink);padding:0 var(--ui-space-l);font-size:var(--ui-dialogue)}")).toHaveLength(
      0,
    );
  });
  it("台詞は18px以上、本文は16px以上。動きを減らす規則がある", () => {
    expect(css).toMatch(/--ui-dialogue:\s*18px/);
    expect(css).toMatch(/--ui-text:\s*16px/);
    expect(styles).toContain("prefers-reduced-motion: reduce");
    expect(styles).toContain("animation: none !important");
  });
});
