import { createHash, createHmac, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";

export const cookieNames = {
  browser: "__Host-aurora-browser",
  session: "__Host-aurora-session",
  registration: "__Host-aurora-register",
} as const;
type Cookie = keyof typeof cookieNames;

export const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const invitePattern = /^[A-Za-z0-9_-]{16,128}$/;
export const randomToken = () => randomBytes(32).toString("base64url");
export const challenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
export const inviteDigest = (code: string) => createHash("sha256").update(code).digest("hex");

export function digest(secret: string, purpose: string, ...values: string[]) {
  return createHmac("sha256", secret)
    .update(JSON.stringify([purpose, ...values]))
    .digest("hex");
}

export function cookie(request: FastifyRequest, name: Cookie): string | undefined {
  const parts = (request.headers.cookie ?? "").split(";").map((part) => part.trim());
  const prefix = cookieNames[name] + "=";
  const matches = parts.filter((part) => part.startsWith(prefix));
  const value = matches.length === 1 ? matches[0]?.slice(prefix.length) : undefined;
  return value && tokenPattern.test(value) ? value : undefined;
}

export function setCookie(reply: FastifyReply, name: Cookie, value: string, maxAge: number) {
  void reply.header(
    "Set-Cookie",
    `${cookieNames[name]}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`,
  );
}

export function clearCookie(reply: FastifyReply, name: Cookie) {
  setCookie(reply, name, "", 0);
}

export function sameOrigin(request: FastifyRequest, origin: string) {
  return request.headers.origin === origin;
}
