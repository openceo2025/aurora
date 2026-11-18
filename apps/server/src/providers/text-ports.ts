import type { Agency, Ports } from "@aurora/contracts";
import { loadPrices, textPrice, type TokenPrice } from "./prices.ts";
import { createCompatibleTextPort } from "./text.ts";

interface TextSettings {
  house: { baseUrl: string; apiKey: string; model: string; provider: string };
  premium: {
    apiKey: string;
    usRegion?: boolean;
    /** 事業者を固定した経路の単価を渡す。カタログの最低価格は使わない。 */
    agencies: readonly { agency: Agency; provider: string; price: TokenPrice }[];
  };
  request?: typeof fetch;
}

export async function createTextPorts({ house, premium, request }: TextSettings): Promise<Ports["text"]> {
  const price = textPrice(await loadPrices(), house.provider, house.model);
  const routes = premium.agencies.flatMap(({ agency, provider, price }) =>
    agency.tier === "premium" && agency.route.adapter === "openrouter"
      ? [{ model: agency.route.model, provider, price }]
      : [],
  );
  return {
    house: createCompatibleTextPort({ ...house, routes: [{ model: house.model, price }], request }),
    premium: createCompatibleTextPort({
      baseUrl: premium.usRegion ? "https://us.openrouter.ai/api/v1" : "https://openrouter.ai/api/v1",
      apiKey: premium.apiKey,
      routes,
      openRouter: true,
      request,
    }),
  };
}
