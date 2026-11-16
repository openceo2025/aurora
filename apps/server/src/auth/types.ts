import type { UserId } from "@aurora/contracts";
import type { FastifyRequest } from "fastify";

/** 認証を通った利用者。 */
export interface AuthUser {
  readonly userId: UserId;
}

/**
 * fake：開発と試験だけの偽の認証。本番では、設定の検査と、部品を作るところの両方で、使えないようにしてある。
 * google：本物のログイン。T-002 が実装する。それまでは、誰も認証しない（安全側）。
 */
export type AuthMode = "fake" | "google";

/** 要求から、利用者を決める部品。認証されていなければ null。 */
export interface AuthProvider {
  readonly mode: AuthMode;
  authenticate(request: FastifyRequest): Promise<AuthUser | null>;
}
