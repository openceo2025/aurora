import type { Config } from "../config.ts";
import type { Db } from "../db/types.ts";
import { createEntryAuth } from "./entry.ts";
import { createFakeAuth } from "./fake.ts";
import { createGoogleOAuth, createUnconfiguredGoogleAuth, type GoogleOAuth } from "./google.ts";
import type { AuthProvider } from "./types.ts";

export { DEFAULT_DEV_USER_ID, DEV_USER_HEADER, createFakeAuth } from "./fake.ts";
export { createUnconfiguredGoogleAuth } from "./google.ts";
export type { AuthMode, AuthProvider, AuthUser } from "./types.ts";

export function createAuthProvider(
  config: Config,
  db: Db,
  now: () => Date = () => new Date(),
  oauth?: GoogleOAuth,
): AuthProvider {
  if (config.authMode === "fake") return createFakeAuth(config.env);
  const provider = oauth ?? (config.google && createGoogleOAuth(config.google, config.publicOrigin, now));
  if (!provider) return createUnconfiguredGoogleAuth();
  return createEntryAuth(config, db, now, provider);
}
