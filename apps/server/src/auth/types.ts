import type { UserId } from "@aurora/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";

export interface AuthUser {
  readonly userId: UserId;
}

export type AuthMode = "fake" | "google";

export interface AuthProvider {
  readonly mode: AuthMode;
  authenticate(request: FastifyRequest): Promise<AuthUser | null>;
  register?(app: FastifyInstance): Promise<void>;
}
