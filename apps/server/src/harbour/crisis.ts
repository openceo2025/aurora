import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

/** 危機の定型文の置き場。監督（director）と同じファイルを読む。 */
const crisisFile = fileURLToPath(new URL("../../../../content/safety/crisis.md", import.meta.url));

/**
 * 危機の定型文（content/safety/crisis.md の text の囲み）を読む。AI に作らせず、そのまま出す。
 * 相談（T-091）では、社員の返事の代わりに、この文を相談の写しに付ける。
 */
export async function loadCrisisText(file = crisisFile) {
  const text = (await readFile(file, "utf8")).match(/```text\r?\n([\s\S]*?)\r?\n```/u)?.[1]?.trim();
  if (!text) throw new Error("危機の定型文が見つかりません。");
  return text;
}
