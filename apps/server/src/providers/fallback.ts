import type { TextPort } from "@aurora/contracts";
import { ProviderRejected } from "./errors.ts";

export interface FallbackOptions {
  /** 標準のモデル。この名前の依頼だけを、控えに回せる。 */
  primary: string;
  /** 控えのモデル。 */
  fallback: string;
  /** 控えに切り替えるときに呼ぶ（数えるため）。 */
  onFallback?(): void;
}

/**
 * 標準のモデルが処理の前に断ったとき（ProviderRejected）だけ、控えのモデルで同じ依頼を1回送り直す。
 * 応答が届き始めたあとや、結果が分からない失敗では切り替えない。標準が処理したかもしれない依頼を、
 * 控えにもう一度処理させないため。控えへの呼び出しは別の冪等キーを使う。
 */
export function withFallback(port: TextPort, { primary, fallback, onFallback }: FallbackOptions): TextPort {
  if (primary === fallback) throw new Error("控えには、標準と別のモデルを指定してください。");
  return {
    async *stream(input, context) {
      if (input.model !== primary) {
        yield* port.stream(input, context);
        return;
      }
      let started = false;
      let refused: ProviderRejected;
      try {
        for await (const chunk of port.stream(input, context)) {
          started = true;
          yield chunk;
        }
        return;
      } catch (error) {
        if (started || !(error instanceof ProviderRejected)) throw error;
        refused = error;
      }
      if (context.signal?.aborted) throw refused;
      onFallback?.();
      try {
        yield* port.stream(
          { ...input, model: fallback },
          { ...context, idempotencyKey: `${context.idempotencyKey}:fallback` },
        );
      } catch (error) {
        // 両方が処理の前に断ったなら、どちらかが再試行できる拒否のとき、関門があとで仕事ごと試し直す。
        if (error instanceof ProviderRejected) throw new ProviderRejected(refused.retryable || error.retryable);
        throw error;
      }
    },
  };
}
