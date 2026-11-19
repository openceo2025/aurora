import { readFile } from "node:fs/promises";
import type { Usage } from "@aurora/contracts";
import { toSafeInteger } from "@aurora/core";
import { z } from "zod";

const unit = z.number().int().nonnegative();
export const TokenPrice = z.object({ input: unit, output: unit, cachedInput: unit.optional() });
export type TokenPrice = z.infer<typeof TokenPrice>;

const PriceBook = z
  .object({
    checkedOn: z.iso.date(),
    text: z
      .array(
        z.object({
          provider: z.string().min(1),
          model: z.string().min(1),
          price: TokenPrice,
          referenceOnly: z.boolean().default(false),
        }),
      )
      .min(1),
  })
  .refine(
    ({ text }) => new Set(text.map(({ provider, model }) => JSON.stringify([provider, model]))).size === text.length,
  );
export type PriceBook = z.infer<typeof PriceBook>;

export async function loadPrices(
  url = new URL("../../../../content/prices.json", import.meta.url),
): Promise<PriceBook> {
  return PriceBook.parse(JSON.parse(await readFile(url, "utf8")));
}

export function textPrice(book: PriceBook, provider: string, model: string): TokenPrice {
  const entry = book.text.find((row) => !row.referenceOnly && row.provider === provider && row.model === model);
  if (!entry) throw new Error("文章モデルに有効な原価の設定がありません。");
  return entry.price;
}

export function priceTokenUsage(price: TokenPrice, inputTokens: number, outputTokens: number, cachedTokens = 0): Usage {
  if (cachedTokens > inputTokens) throw new Error("文章の使用量が正しくありません。");
  const microPerMillion =
    BigInt(inputTokens - cachedTokens) * BigInt(price.input) +
    BigInt(cachedTokens) * BigInt(price.cachedInput ?? price.input) +
    BigInt(outputTokens) * BigInt(price.output);
  return {
    inputTokens,
    outputTokens,
    cachedTokens,
    costMicroUsd: toSafeInteger((microPerMillion + 999_999n) / 1_000_000n),
  };
}
