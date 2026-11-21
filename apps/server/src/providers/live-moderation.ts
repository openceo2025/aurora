import { evaluateModeration } from "./moderation-eval.ts";
import { createModerationPort } from "./moderation.ts";
import { createSafetyModerationPort, layerModeration } from "./safety-moderation.ts";
import { loadPrices, textPrice } from "./prices.ts";
import { createCompatibleTextPort, deepInfraBaseUrl } from "./text.ts";

export async function runModerationEvaluation(env: NodeJS.ProcessEnv, request?: typeof fetch) {
  const apiKey = env.TEXT_HOUSE_API_KEY?.trim();
  const safetyKey = env.OPENAI_API_KEY?.trim();
  const model = env.STORY_MODERATION_MODEL?.trim();
  if (!apiKey || !safetyKey || !model)
    throw new Error("OPENAI_API_KEY、TEXT_HOUSE_API_KEY、STORY_MODERATION_MODEL を確認してください。");

  const price = textPrice(await loadPrices(), "deepinfra", model);
  const text = createCompatibleTextPort({ baseUrl: deepInfraBaseUrl, apiKey, routes: [{ model, price }], request });
  const rows = await evaluateModeration(
    layerModeration(createSafetyModerationPort(safetyKey, request), createModerationPort(text, model)),
  );
  const passed = rows.filter(({ differences }) => differences.length === 0).length;
  return { model, passed, total: rows.length, rows };
}

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--run") {
    console.error("オーナーが実接続を了承した場合のみ --run を指定してください。");
    process.exitCode = 1;
    return;
  }
  const report = await runModerationEvaluation(process.env);
  console.log(JSON.stringify(report, null, 2));
  if (report.passed !== report.total) process.exitCode = 1;
}

if (import.meta.main) {
  main().catch(() => {
    console.error(
      "審査評価を開始できませんでした。OPENAI_API_KEY、TEXT_HOUSE_API_KEY、STORY_MODERATION_MODEL、価格表を確認してください。",
    );
    process.exitCode = 1;
  });
}
