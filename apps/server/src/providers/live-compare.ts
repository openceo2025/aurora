import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { compareModels, renderReport } from "./brief-eval.ts";
import { loadPrices, textPrice } from "./prices.ts";
import { createCompatibleTextPort, deepInfraBaseUrl } from "./text.ts";
import { createToolProbe } from "./tool-probe.ts";

/** 港の相談室の候補（T-083）。どちらも DeepInfra の定価で原価を積む。 */
export const compareModelIds = ["deepseek-ai/DeepSeek-V4.1-Flash", "zai-org/GLM-5.3-Flash"] as const;

export async function runComparison(
  env: NodeJS.ProcessEnv,
  { request, now = () => performance.now() }: { request?: typeof fetch; now?: () => number } = {},
) {
  const apiKey = env.TEXT_HOUSE_API_KEY?.trim();
  if (!apiKey) throw new Error("TEXT_HOUSE_API_KEY を確認してください。");
  const book = await loadPrices();
  const models = compareModelIds.map((model) => ({ model, price: textPrice(book, "deepinfra", model) }));
  const text = createCompatibleTextPort({ baseUrl: deepInfraBaseUrl, apiKey, routes: models, request });
  const probe = createToolProbe({ baseUrl: deepInfraBaseUrl, apiKey, request });
  return compareModels({ text, probe, models, now });
}

async function main() {
  if (!process.argv.slice(2).includes("--run")) {
    console.error("オーナーが実接続を了承した場合のみ --run を指定してください。");
    process.exitCode = 1;
    return;
  }
  const result = await runComparison(process.env);
  const checkedAt = new Date().toISOString();
  const folder = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.data/evals");
  await mkdir(folder, { recursive: true });
  const name = "compare-" + checkedAt.replace(/[:.]/g, "-");
  await writeFile(path.join(folder, name + ".json"), JSON.stringify({ checkedAt, ...result }, null, 2));
  await writeFile(path.join(folder, name + ".md"), renderReport(result, checkedAt));
  for (const s of result.summary) {
    console.log(
      JSON.stringify({
        model: s.model,
        consults: s.consults,
        firstMsP50: s.firstMs.p50,
        totalMsP50: s.totalMs.p50,
        toolCorrect: `${s.toolCorrect}/${s.toolAttempts}`,
        argsValid: `${s.argsValid}/${s.toolAttempts}`,
        costMicroUsd: s.costMicroUsd,
        failures: s.failures,
        skipped: s.skipped,
      }),
    );
  }
  console.log("結果：" + path.join(folder, name + ".md"));
}

if (import.meta.main) {
  main().catch(() => {
    console.error("比べる処理を開始できませんでした。TEXT_HOUSE_API_KEY と価格表を確認してください。");
    process.exitCode = 1;
  });
}
