import { UserId } from "@aurora/contracts";
import type { NodeEnv } from "../config.ts";
import type { AuthProvider } from "./types.ts";

/** 偽の利用者を切り替えるための要求ヘッダー。値は UUID。 */
export const DEV_USER_HEADER = "x-dev-user";

/** ヘッダーがないときの、偽の利用者。 */
export const DEFAULT_DEV_USER_ID = UserId.parse("00000000-0000-4000-8000-000000000001");

/**
 * 開発と試験のための、偽の認証。本番の設定では作れない。
 * 開発サーバーを同じネットワークに公開すると（dev:lan）、誰でもこの偽の利用者になれる。信用できるネットワークでだけ使う。
 */
export function createFakeAuth(env: NodeEnv): AuthProvider {
  if (env === "production") throw new Error("本番の設定では、偽の認証を作れません。");
  return {
    mode: "fake",
    async authenticate(request) {
      const header = request.headers[DEV_USER_HEADER];
      if (header === undefined) return { userId: DEFAULT_DEV_USER_ID };
      const parsed = UserId.safeParse(Array.isArray(header) ? header[0] : header);
      return parsed.success ? { userId: parsed.data } : null;
    },
  };
}
