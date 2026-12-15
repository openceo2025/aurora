import { readFile } from "node:fs/promises";
import { openBrowserTrials } from "./trial-browser.ts";
import { trialResult } from "./trial.ts";
const browser = await openBrowserTrials();
try {
  for (const file of process.argv.slice(2)) {
    const html = await readFile(file, "utf8");
    const report = await browser.run(html);
    console.log("=====", file.split(/[\\/]/).at(-1));
    console.log(
      trialResult(report, { path: "game.html", version: 1, source: html, written: false, left: 2 })
        .split("\n")
        .filter((l) => /秒 |止まって|変わりません|最後/.test(l))
        .join("\n"),
    );
  }
} finally {
  await browser.close();
}
