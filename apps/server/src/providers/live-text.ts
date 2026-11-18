import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { loadPrices, textPrice } from "./prices.ts";
import { createCompatibleTextPort } from "./text.ts";

async function main() {
  const names = ["TEXT_HOUSE_BASE_URL", "TEXT_HOUSE_API_KEY", "TEXT_HOUSE_MODEL"] as const;
  const missing = names.filter((name) => !process.env[name]?.trim());
  if (missing.length > 0) {
    console.error(`必要な設定: ${missing.join(", ")}`);
    process.exitCode = 1;
    return;
  }
  const [baseUrl, apiKey, model] = names.map((name) => process.env[name] ?? "");
  if (!baseUrl || !apiKey || !model) return;
  const provider = new URL(baseUrl).hostname === "api.fireworks.ai" ? "fireworks" : "deepinfra";
  const port = createCompatibleTextPort({
    baseUrl,
    apiKey,
    routes: [{ model, price: textPrice(await loadPrices(), provider, model) }],
  });
  const start = performance.now();
  const signal = AbortSignal.timeout(30_000);
  for await (const event of port.stream(
    {
      model,
      system: "短い定型の挨拶だけを出す。",
      messages: [{ role: "user", content: "こんにちは、と返してください。" }],
      maxOutputTokens: 32,
    },
    { idempotencyKey: randomUUID(), signal },
  )) {
    if (event.type === "done") {
      console.log(
        JSON.stringify({ costMicroUsd: event.usage.costMicroUsd, elapsedMs: Math.round(performance.now() - start) }),
      );
    }
  }
}

main().catch(() => {
  console.error("文章の接続確認が完了しませんでした。");
  process.exitCode = 1;
});
