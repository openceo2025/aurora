import type { TextPort } from "@aurora/contracts";
import { withFallback } from "./fallback.ts";
import { loadPrices, textPrice } from "./prices.ts";
import { createCompatibleTextPort, deepInfraBaseUrl } from "./text.ts";

export interface HouseOptions {
  /** DeepInfra の鍵。 */
  apiKey: string;
  /** 標準のモデル。 */
  model: string;
  /** 控えのモデル。標準が処理の前に断ったときだけ使う。 */
  fallbackModel?: string;
  request?: typeof fetch;
  onFallback?(): void;
}

/**
 * DeepInfra の文章の接続口を作る。価格表に有効な単価がないモデルは断る。
 * 内容の線引きはモデル自身の安全の仕組みに任せ、Aurora の側では審査しない（01の0の5、T-095）。
 */
export async function createHousePorts({
  apiKey,
  model,
  fallbackModel,
  request,
  onFallback,
}: HouseOptions): Promise<{ text: TextPort }> {
  const book = await loadPrices();
  const models = [...new Set([model, ...(fallbackModel ? [fallbackModel] : [])])];
  const routes = models.map((name) => ({ model: name, price: textPrice(book, "deepinfra", name) }));
  const direct = createCompatibleTextPort({ baseUrl: deepInfraBaseUrl, apiKey, routes, request });
  return {
    text: fallbackModel ? withFallback(direct, { primary: model, fallback: fallbackModel, onFallback }) : direct,
  };
}
