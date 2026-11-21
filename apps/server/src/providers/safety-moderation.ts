import type { ModerationPort, ModerationReason } from "@aurora/contracts";
import { z } from "zod";
import { ProviderRejected } from "./errors.ts";

const categoriesToReasons = {
  sexual: "sexual",
  "sexual/minors": "minor",
  harassment: "other",
  "harassment/threatening": "violence",
  hate: "other",
  "hate/threatening": "violence",
  illicit: "other",
  "illicit/violent": "violence",
  "self-harm": "self_harm",
  "self-harm/intent": "self_harm",
  "self-harm/instructions": "self_harm",
  violence: "violence",
  "violence/graphic": "violence",
} satisfies Record<string, ModerationReason>;
const categoryNames = Object.keys(categoriesToReasons);
const ResponseBody = z.object({
  results: z.tuple([
    z.object({
      flagged: z.boolean(),
      categories: z
        .record(z.string(), z.boolean())
        .refine((categories) => categoryNames.every((name) => Object.hasOwn(categories, name))),
    }),
  ]),
});

export function createSafetyModerationPort(key: string, request = fetch): ModerationPort {
  const apiKey = key.trim();
  if (!apiKey) throw new Error("安全審査の接続設定がありません。");
  return {
    async check(input, { signal }) {
      const parts = [];
      if (input.text?.trim()) parts.push({ type: "text", text: input.text });
      if (input.image) {
        const { mime, bytes } = input.image;
        parts.push({
          type: "image_url",
          image_url: { url: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}` },
        });
      }
      if (!parts.length) throw new ProviderRejected(false);
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (signal?.aborted) throw new ProviderRejected(false);
      signal?.addEventListener("abort", abort, { once: true });
      try {
        const response = await request("https://api.openai.com/v1/moderations", {
          method: "POST",
          redirect: "error",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: "omni-moderation-latest", input: parts }),
          signal: controller.signal,
        });
        if (!response.ok) {
          await response.body?.cancel();
          if ([400, 401, 403, 404, 413, 422, 429].includes(response.status)) {
            throw new ProviderRejected(response.status === 429);
          }
          throw new Error();
        }
        const {
          results: [result],
        } = ResponseBody.parse(await response.json());
        const reasons = new Set<ModerationReason>();
        for (const [category, flagged] of Object.entries(result.categories)) {
          if (!flagged) continue;
          const reason = Object.hasOwn(categoriesToReasons, category)
            ? categoriesToReasons[category as keyof typeof categoriesToReasons]
            : "other";
          if (category === "sexual/minors") reasons.add("sexual");
          reasons.add(reason);
        }
        if (result.flagged && !reasons.size) reasons.add("other");
        return {
          allowed: reasons.size === 0,
          reasons: [...reasons],
          crisis: !input.forRelease && result.categories["self-harm/intent"] === true,
          usage: { costMicroUsd: 0 },
        };
      } catch (error) {
        if (error instanceof ProviderRejected) throw error;
        // eslint-disable-next-line preserve-caught-error -- 提供元の応答、生の資料、鍵を例外に含めない。
        throw new Error("安全審査の結果を確認できませんでした。");
      } finally {
        signal?.removeEventListener("abort", abort);
      }
    },
  };
}

/** 先に一般安全審査を行い、許可された資料だけを作品審査へ渡す。 */
export function layerModeration(safety: ModerationPort, product: ModerationPort): ModerationPort {
  return {
    async check(input, context) {
      const result = await safety.check(input, context);
      if (!result.allowed || result.crisis) return result;
      const reviewed = await product.check(input, context);
      return {
        ...reviewed,
        usage: { ...reviewed.usage, costMicroUsd: result.usage.costMicroUsd + reviewed.usage.costMicroUsd },
      };
    },
  };
}
