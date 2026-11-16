import type { Config } from "../config.ts";
import { createFakeAuth } from "./fake.ts";
import { createUnconfiguredGoogleAuth } from "./google.ts";
import type { AuthProvider } from "./types.ts";

export { DEFAULT_DEV_USER_ID, DEV_USER_HEADER, createFakeAuth } from "./fake.ts";
export { createUnconfiguredGoogleAuth } from "./google.ts";
export type { AuthMode, AuthProvider, AuthUser } from "./types.ts";

/** 設定に合わせて、認証の部品を作る。 */
export function createAuthProvider(config: Config): AuthProvider {
  return config.authMode === "fake" ? createFakeAuth(config.env) : createUnconfiguredGoogleAuth();
}
