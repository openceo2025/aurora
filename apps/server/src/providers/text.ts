import type { AbortSignalLike, TextMessage, TextPort } from "@aurora/contracts";
import { z } from "zod";
import { ProviderRejected } from "./errors.ts";
import { TokenPrice, priceTokenUsage } from "./prices.ts";

export const deepInfraBaseUrl = "https://api.deepinfra.com/v1/openai";

const count = z.number().int().nonnegative();
const Chunk = z.object({
  error: z.unknown().optional(),
  choices: z
    .array(
      z.object({
        delta: z.object({ content: z.string().nullish() }).optional(),
        finish_reason: z.string().nullish(),
      }),
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: count,
      completion_tokens: count,
      prompt_tokens_details: z.object({ cached_tokens: count.optional() }).nullish(),
    })
    .nullish(),
});

export interface TextRoute {
  model: string;
  price: TokenPrice;
  /** OpenRouter のモデルごとに承認済みの事業者を1つ指定する。 */
  provider?: string;
}

interface TextOptions {
  baseUrl: string;
  apiKey: string;
  routes: readonly TextRoute[];
  openRouter?: boolean;
  request?: typeof fetch;
}

function protocolMessage(message: TextMessage) {
  return {
    role: message.role,
    content:
      typeof message.content === "string"
        ? message.content
        : message.content.map((part) =>
            part.type === "text"
              ? part
              : {
                  type: "image_url",
                  image_url: { url: `data:${part.mime};base64,${Buffer.from(part.bytes).toString("base64")}` },
                },
          ),
  };
}

async function* chunks(body: ReadableStream<Uint8Array>) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let data: string[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 2_000_000) throw new Error("文章の応答が長すぎます。");
      buffer += value;
      let cursor = buffer.indexOf("\n");
      while (cursor >= 0) {
        const line = buffer.slice(0, cursor).replace(/\r$/, "");
        buffer = buffer.slice(cursor + 1);
        if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
        if (line === "" && data.length > 0) {
          yield data.join("\n");
          data = [];
        }
        cursor = buffer.indexOf("\n");
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function abortFor(signal?: AbortSignalLike) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener("abort", abort, { once: true });
  return { signal: controller.signal, close: () => signal?.removeEventListener("abort", abort) };
}

export function createCompatibleTextPort({
  baseUrl,
  apiKey,
  routes,
  openRouter = false,
  request = fetch,
}: TextOptions): TextPort {
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !apiKey.trim()) {
    throw new Error("文章の接続設定が正しくありません。");
  }
  if (openRouter && !["openrouter.ai", "us.openrouter.ai"].includes(url.host)) {
    throw new Error("OpenRouter の接続先が正しくありません。");
  }
  url.pathname = url.pathname.replace(/\/$/, "") + "/chat/completions";
  const configured = new Map(routes.map((route) => [route.model, { ...route, price: TokenPrice.parse(route.price) }]));

  return {
    async *stream(input, context) {
      const route = configured.get(input.model);
      if (!route || (openRouter && !route.provider)) throw new ProviderRejected(false);
      const abort = abortFor(context.signal);
      try {
        const response = await request(url, {
          method: "POST",
          redirect: "error",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            Accept: "text/event-stream",
            "Idempotency-Key": context.idempotencyKey,
          },
          body: JSON.stringify({
            model: route.model,
            messages: [{ role: "system", content: input.system }, ...input.messages.map(protocolMessage)],
            max_tokens: input.maxOutputTokens,
            temperature: input.temperature,
            response_format: input.json ? { type: "json_object" } : undefined,
            stream: true,
            stream_options: { include_usage: true },
            ...(openRouter
              ? { provider: { only: [route.provider], allow_fallbacks: false, data_collection: "deny", zdr: true } }
              : {}),
          }),
          signal: abort.signal,
        });
        if (!response.ok) {
          await response.body?.cancel();
          // 503 は、提供元が一時的に受け付けなかった（処理していない）。500・502・504 は結果が分からない。
          if ([400, 401, 402, 403, 404, 413, 422, 429, 503].includes(response.status)) {
            throw new ProviderRejected(response.status === 429 || response.status === 503);
          }
          throw new Error("文章の提供元が応答できませんでした。");
        }
        if (!response.body) throw new Error("文章の応答がありません。");

        let text = "";
        let usage;
        let finished = false;
        for await (const data of chunks(response.body)) {
          if (data === "[DONE]") {
            finished = true;
            break;
          }
          const packet = Chunk.safeParse(JSON.parse(data));
          if (!packet.success || packet.data.error !== undefined) throw new Error("文章の応答が正しくありません。");
          const reply = packet.data;
          for (const choice of reply.choices ?? []) {
            if (choice.finish_reason && !["stop", "length"].includes(choice.finish_reason)) {
              throw new Error("文章を最後まで受け取れませんでした。");
            }
            const delta = choice.delta?.content;
            if (delta) {
              text += delta;
              yield { type: "delta", text: delta };
            }
          }
          if (reply.usage) {
            usage = priceTokenUsage(
              route.price,
              reply.usage.prompt_tokens,
              reply.usage.completion_tokens,
              reply.usage.prompt_tokens_details?.cached_tokens,
            );
          }
        }
        if (!finished || !usage || !text) throw new Error("文章の結果や使用量がそろいませんでした。");
        yield { type: "done", text, usage };
      } catch (error) {
        if (error instanceof ProviderRejected) throw error;
        // eslint-disable-next-line preserve-caught-error -- URL、応答本文、指示、キーを例外に含めない。
        throw new Error("文章の生成結果を確かめられませんでした。");
      } finally {
        abort.close();
      }
    },
  };
}
