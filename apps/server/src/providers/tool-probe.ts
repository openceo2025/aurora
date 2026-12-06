import type { AbortSignalLike, Usage } from "@aurora/contracts";
import { z } from "zod";
import { ProviderRejected } from "./errors.ts";
import { TokenPrice, priceTokenUsage } from "./prices.ts";

// モデルの比べ方（T-083）だけで使う、OpenAI 互換のツール呼び出し。製品の文章の接続口は変えない。

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema の object。 */
  parameters: Record<string, unknown>;
}

export interface ToolProbeRequest {
  model: string;
  price: TokenPrice;
  /** DeepInfra はツール呼び出しでシステムの指示を使わないよう案内しているので、指示も利用者の発言に入れる。 */
  prompt: string;
  tools: readonly ToolDefinition[];
  maxOutputTokens: number;
}

export interface ToolCall {
  name: string;
  /** JSON として読めなかった引数は undefined。 */
  arguments: unknown;
}

export interface ToolProbeResult {
  calls: ToolCall[];
  text: string;
  usage: Usage;
}

export interface ToolProbe {
  call(
    input: ToolProbeRequest,
    context: { idempotencyKey: string; signal?: AbortSignalLike },
  ): Promise<ToolProbeResult>;
}

const count = z.number().int().nonnegative();
const Reply = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(z.object({ function: z.object({ name: z.string(), arguments: z.string().nullish() }) }))
            .nullish(),
        }),
        finish_reason: z.string().nullish(),
      }),
    )
    .min(1),
  usage: z.object({
    prompt_tokens: count,
    completion_tokens: count,
    prompt_tokens_details: z.object({ cached_tokens: count.optional() }).nullish(),
  }),
});

function readArguments(raw: string | null | undefined): unknown {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

export function createToolProbe({
  baseUrl,
  apiKey,
  request = fetch,
}: {
  baseUrl: string;
  apiKey: string;
  request?: typeof fetch;
}): ToolProbe {
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !apiKey.trim()) {
    throw new Error("文章の接続設定が正しくありません。");
  }
  url.pathname = url.pathname.replace(/\/$/, "") + "/chat/completions";

  return {
    async call(input, context) {
      const price = TokenPrice.parse(input.price);
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (context.signal?.aborted) abort();
      context.signal?.addEventListener("abort", abort, { once: true });
      try {
        const response = await request(url, {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": context.idempotencyKey,
          },
          body: JSON.stringify({
            model: input.model,
            messages: [{ role: "user", content: input.prompt }],
            tools: input.tools.map(({ name, description, parameters }) => ({
              type: "function",
              function: { name, description, parameters },
            })),
            tool_choice: "auto",
            temperature: 0.2,
            max_tokens: input.maxOutputTokens,
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          await response.body?.cancel();
          if ([400, 401, 402, 403, 404, 413, 422, 429].includes(response.status)) {
            throw new ProviderRejected(response.status === 429);
          }
          throw new Error("文章の提供元が応答できませんでした。");
        }
        const reply = Reply.parse(await response.json());
        const message = reply.choices[0]!.message;
        return {
          calls: (message.tool_calls ?? []).map((call) => ({
            name: call.function.name,
            arguments: readArguments(call.function.arguments),
          })),
          text: message.content ?? "",
          usage: priceTokenUsage(
            price,
            reply.usage.prompt_tokens,
            reply.usage.completion_tokens,
            reply.usage.prompt_tokens_details?.cached_tokens,
          ),
        };
      } catch (error) {
        if (error instanceof ProviderRejected) throw error;
        // eslint-disable-next-line preserve-caught-error -- URL、応答本文、指示、キーを例外に含めない。
        throw new Error("ツール呼び出しの結果を確かめられませんでした。");
      } finally {
        context.signal?.removeEventListener("abort", abort);
      }
    },
  };
}
