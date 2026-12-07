import { evaluateModeration } from "./moderation-eval.ts";
import { createModerationPort } from "./moderation.ts";
import { createSafetyModerationPort, layerModeration } from "./safety-moderation.ts";
import { loadPrices, textPrice } from "./prices.ts";
import { createCompatibleTextPort, deepInfraBaseUrl } from "./text.ts";

/**
 * 合成の例（`moderation-eval.ts`）で審査を評価する。STORY_SAFETY=deepinfra なら DeepInfra の作品審査だけ（OpenAI を呼ばない）。
 * 省略時と openai は、OpenAI の一般審査を先に通す。審査のモデルは STORY_MODERATION_MODEL、なければ TEXT_HOUSE_MODEL。
 */
export async function runModerationEvaluation(env: NodeJS.ProcessEnv, request?: typeof fetch) {
  const safety = env.STORY_SAFETY?.trim() || "openai";
  if (safety !== "openai" && safety !== "deepinfra")
    throw new Error("STORY_SAFETY は deepinfra か openai にしてください。");
  const apiKey = env.TEXT_HOUSE_API_KEY?.trim();
  const safetyKey = env.OPENAI_API_KEY?.trim();
  const model = env.STORY_MODERATION_MODEL?.trim() || env.TEXT_HOUSE_MODEL?.trim();
  if (!apiKey || !model || (safety === "openai" && !safetyKey)) {
    throw new Error(
      safety === "openai"
        ? "OPENAI_API_KEY、TEXT_HOUSE_API_KEY、STORY_MODERATION_MODEL を確認してください。"
        : "TEXT_HOUSE_API_KEY と、STORY_MODERATION_MODEL か TEXT_HOUSE_MODEL を確認してください。",
    );
  }

  const price = textPrice(await loadPrices(), "deepinfra", model);
  const text = createCompatibleTextPort({ baseUrl: deepInfraBaseUrl, apiKey, routes: [{ model, price }], request });
  const classifier = createModerationPort(text, model);
  const rows = await evaluateModeration(
    safety === "openai" && safetyKey
      ? layerModeration(createSafetyModerationPort(safetyKey, request), classifier)
      : classifier,
  );
  const passed = rows.filter(({ differences }) => differences.length === 0).length;
  const costMicroUsd = rows.reduce((sum, row) => sum + (row.costMicroUsd ?? 0), 0);
  return { safety, model, passed, total: rows.length, costMicroUsd, rows };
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
      "審査評価を開始できませんでした。STORY_SAFETY、TEXT_HOUSE_API_KEY、審査のモデル、価格表（OpenAIを使うときは OPENAI_API_KEY）を確認してください。",
    );
    process.exitCode = 1;
  });
}
