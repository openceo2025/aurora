import type { ModerationPort, TextPort } from "@aurora/contracts";
import { withFallback } from "./fallback.ts";
import { createModerationPort } from "./moderation.ts";
import { loadPrices, textPrice } from "./prices.ts";
import { createSafetyModerationPort, layerModeration } from "./safety-moderation.ts";
import { createCompatibleTextPort, deepInfraBaseUrl } from "./text.ts";

/** 安全審査のやり方。deepinfra は DeepInfra の作品審査だけ。openai は OpenAI の一般審査を先に通す。 */
export type SafetyMode = "deepinfra" | "openai";

export interface HouseOptions {
  /** DeepInfra の鍵。 */
  apiKey: string;
  /** 標準のモデル。 */
  model: string;
  /** 控えのモデル。標準が処理の前に断ったときだけ使う。 */
  fallbackModel?: string;
  /** 作品審査のモデル。 */
  moderationModel: string;
  safety: { mode: "deepinfra" } | { mode: "openai"; apiKey: string };
  request?: typeof fetch;
  onFallback?(): void;
}

/** DeepInfra の文章と審査の接続口を作る。価格表に有効な単価がないモデルは断る。 */
export async function createHousePorts({
  apiKey,
  model,
  fallbackModel,
  moderationModel,
  safety,
  request,
  onFallback,
}: HouseOptions): Promise<{ text: TextPort; moderation: ModerationPort }> {
  const book = await loadPrices();
  const models = [...new Set([model, moderationModel, ...(fallbackModel ? [fallbackModel] : [])])];
  const routes = models.map((name) => ({ model: name, price: textPrice(book, "deepinfra", name) }));
  const direct = createCompatibleTextPort({ baseUrl: deepInfraBaseUrl, apiKey, routes, request });
  const text = fallbackModel ? withFallback(direct, { primary: model, fallback: fallbackModel, onFallback }) : direct;
  const classifier = createModerationPort(text, moderationModel);
  return {
    text,
    moderation:
      safety.mode === "openai"
        ? layerModeration(createSafetyModerationPort(safety.apiKey, request), classifier)
        : classifier,
  };
}
