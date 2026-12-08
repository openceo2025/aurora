import { z } from "zod";
import { ProviderRejected } from "./errors.ts";

/**
 * 実AIの確かめ（live:harbour・live:consult）で、呼び出しが結果を返せなかった理由の種類。
 * refused：提供元が処理の前に断った。malformed：AI は応答したが、JSON でない、または決まった形でない。
 * timeout：時間を過ぎた。unknown：それ以外（回線、500番台、途中で切れた応答など。接続口が中身を伏せる）。
 * 例外の文言や応答の本文は残さない（T-086）。
 */
export type Failure = "refused" | "malformed" | "timeout" | "unknown";

export function failureOf(error: unknown, signal?: { readonly aborted: boolean }): Failure {
  // 時間切れでは、接続口が中身を伏せた例外や、断りの例外になることがあるので、先に見る。
  if (signal?.aborted) return "timeout";
  if (error instanceof ProviderRejected) return "refused";
  if (error instanceof SyntaxError || error instanceof z.ZodError) return "malformed";
  return "unknown";
}
