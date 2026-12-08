import type { AbortSignalLike, TextMessage, TextPort, TextRequest, ToolCall } from "@aurora/contracts";
import { z } from "zod";
import { ProviderRejected, ProviderUnknown } from "./errors.ts";
import { TokenPrice, priceTokenUsage } from "./prices.ts";

export const deepInfraBaseUrl = "https://api.deepinfra.com/v1/openai";

const count = z.number().int().nonnegative();
const Chunk = z.object({
  error: z.unknown().optional(),
  choices: z
    .array(
      z.object({
        delta: z
          .object({
            content: z.string().nullish(),
            /** 道具の呼び出しの差分。同じ index の断片を順につなぐ（T-096）。 */
            tool_calls: z
              .array(
                z.object({
                  index: count,
                  id: z.string().nullish(),
                  function: z.object({ name: z.string().nullish(), arguments: z.string().nullish() }).nullish(),
                }),
              )
              .nullish(),
          })
          .optional(),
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

function protocolContent(content: Exclude<TextMessage, { role: "tool" }>["content"]) {
  return typeof content === "string"
    ? content
    : content.map((part) =>
        part.type === "text"
          ? part
          : {
              type: "image_url",
              image_url: { url: `data:${part.mime};base64,${Buffer.from(part.bytes).toString("base64")}` },
            },
      );
}

function protocolMessage(message: TextMessage) {
  if (message.role === "tool") return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  if (message.role === "assistant" && message.toolCalls?.length) {
    return {
      role: "assistant",
      // 道具だけを呼んだ返事は、本文を null で送る（OpenAI 互換の形）。
      content: message.content === "" ? null : protocolContent(message.content),
      tool_calls: message.toolCalls.map(({ id, name, arguments: args }) => ({
        id,
        type: "function",
        function: { name, arguments: args },
      })),
    };
  }
  return { role: message.role, content: protocolContent(message.content) };
}

/**
 * 送る発言。道具を渡すときは、DeepInfra の案内（T-083）に合わせて、指示をシステムの指示にせず、
 * 最初の利用者の発言の頭に置く。道具がなければ、今までどおりシステムの指示で送る。
 */
function protocolMessages(input: TextRequest) {
  const messages = input.messages.map(protocolMessage);
  if (!input.tools?.length) return [{ role: "system", content: input.system }, ...messages];
  if (!input.system) return messages;
  const [first, ...rest] = input.messages;
  if (first?.role !== "user") return [{ role: "user", content: input.system }, ...messages];
  const content: TextMessage["content"] =
    typeof first.content === "string"
      ? `${input.system}

${first.content}`
      : [{ type: "text", text: input.system }, ...first.content];
  return [protocolMessage({ role: "user", content }), ...rest.map(protocolMessage)];
}

/** 流れてくる道具の呼び出しの断片を、index ごとにつなぐ。 */
interface ToolCallDraft {
  id: string;
  name: string;
  arguments: string;
}

/** 文章の接続口の中だけで使う、理由の符号つきの例外。外へは ProviderUnknown にして渡す。 */
class Unclear extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super("文章の生成結果を確かめられませんでした。");
    this.reason = reason;
  }
}

/** 提供元の終わりの理由を、符号に使える形にする（英小文字と_だけ、24字まで）。 */
function finishReason(reason: string) {
  return /^[a-z_]{1,24}$/.test(reason) ? `finish_${reason}` : "finish_other";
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
      if (size > 2_000_000) throw new Unclear("too_long");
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

  /** 要求を送る。応答が届く前に失敗したら（接続できない、切れた）、network とする。 */
  async function send(target: URL, init: RequestInit) {
    try {
      return await request(target, init);
    } catch {
      throw new Unclear("network");
    }
  }

  return {
    async *stream(input, context) {
      const route = configured.get(input.model);
      if (!route || (openRouter && !route.provider)) throw new ProviderRejected(false);
      const abort = abortFor(context.signal);
      try {
        const response = await send(url, {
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
            messages: protocolMessages(input),
            max_tokens: input.maxOutputTokens,
            temperature: input.temperature,
            response_format: input.json ? { type: "json_object" } : undefined,
            ...(input.tools?.length
              ? {
                  tools: input.tools.map(({ name, description, parameters }) => ({
                    type: "function",
                    function: { name, description, parameters },
                  })),
                  tool_choice: "auto",
                }
              : {}),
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
          throw new Unclear(`http_${response.status}`);
        }
        if (!response.body) throw new Unclear("no_body");

        let text = "";
        let usage;
        let finished = false;
        const drafts = new Map<number, ToolCallDraft>();
        for await (const data of chunks(response.body)) {
          if (data === "[DONE]") {
            finished = true;
            break;
          }
          let json: unknown;
          try {
            json = JSON.parse(data);
          } catch {
            throw new Unclear("bad_packet");
          }
          const packet = Chunk.safeParse(json);
          if (!packet.success) throw new Unclear("bad_packet");
          if (packet.data.error !== undefined) throw new Unclear("error_packet");
          const reply = packet.data;
          for (const choice of reply.choices ?? []) {
            const allowed = input.tools?.length ? ["stop", "length", "tool_calls"] : ["stop", "length"];
            if (choice.finish_reason && !allowed.includes(choice.finish_reason)) {
              throw new Unclear(finishReason(choice.finish_reason));
            }
            const delta = choice.delta?.content;
            if (delta) {
              text += delta;
              yield { type: "delta", text: delta };
            }
            for (const part of choice.delta?.tool_calls ?? []) {
              if (!input.tools?.length) throw new Unclear("unexpected_tool_call");
              const draft = drafts.get(part.index) ?? { id: "", name: "", arguments: "" };
              // 番号と名前は、最初の断片で来る（OpenAI の流し方）。あとの断片で同じものが来ても、つながない。
              if (part.id && !draft.id) draft.id = part.id;
              if (part.function?.name && !draft.name) draft.name = part.function.name;
              if (part.function?.arguments) draft.arguments += part.function.arguments;
              drafts.set(part.index, draft);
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
        if (!finished) throw new Unclear("no_done");
        if (!usage) throw new Unclear("no_usage");
        // 呼び出しの番号を付けないモデルもあるので、そのときは index から作る。名前のない呼び出しは読めない。
        const toolCalls: ToolCall[] = [...drafts.entries()]
          .sort(([a], [b]) => a - b)
          .map(([index, draft]) => ({ ...draft, id: draft.id || `call_${index}` }));
        if (toolCalls.some(({ name }) => !name)) throw new Unclear("bad_tool_call");
        if (!text && toolCalls.length === 0) throw new Unclear("no_text");
        yield toolCalls.length > 0 ? { type: "done", text, usage, toolCalls } : { type: "done", text, usage };
      } catch (error) {
        if (error instanceof ProviderRejected) throw error;
        // 時間切れや中止では、どこで止まっても aborted とする。それ以外は理由の符号だけを渡す。
        const reason = abort.signal.aborted ? "aborted" : error instanceof Unclear ? error.reason : "stream";
        // 元の例外は渡さない（cause にも入れない）。URL、応答本文、指示、キーを例外に含めない。
        throw new ProviderUnknown(reason);
      } finally {
        abort.close();
      }
    },
  };
}
