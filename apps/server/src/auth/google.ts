import type { AuthProvider } from "./types.ts";

/**
 * 本物のログイン（Google）の置き場所。T-002 が、セッションとGoogleログインを実装して、これを置き換える。
 * それまでは、誰も認証しない。つまり、本番の設定で起動しても、認証が必要な経路には、誰も入れない。
 */
export function createUnconfiguredGoogleAuth(): AuthProvider {
  return {
    mode: "google",
    async authenticate() {
      return null;
    },
  };
}
