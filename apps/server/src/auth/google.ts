import { z } from "zod";
import type { AuthProvider } from "./types.ts";

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const TokenReply = z.object({
  id_token: z
    .string()
    .max(16_384)
    .regex(/^[\w-]+\.[\w-]+\.[\w-]+$/),
});
const Claims = z.object({
  iss: z.enum(["https://accounts.google.com", "accounts.google.com"]),
  aud: z.string(),
  azp: z.string().optional(),
  nonce: z.string(),
  exp: z.number().int(),
  iat: z.number().int(),
  sub: z.string().regex(/^[\x21-\x7e]{1,255}$/),
  name: z.string().trim().max(100).optional().catch(undefined),
  email: z.email().optional().catch(undefined),
  email_verified: z.union([z.boolean(), z.enum(["true", "false"])]).optional(),
  hd: z.string().optional(),
});

export interface GoogleOAuth {
  authorizationUrl(input: { state: string; challenge: string; nonce: string }): string;
  exchange(input: { code: string; verifier: string; nonce: string }): Promise<GoogleIdentity>;
}

export interface GoogleIdentity {
  sub: string;
  displayName: string;
  adminEmail?: string;
}

export interface GoogleCredentials {
  clientId: string;
  clientSecret: string;
}

export function createGoogleOAuth(
  credentials: GoogleCredentials,
  origin: string,
  now: () => Date,
  send: typeof fetch = fetch,
): GoogleOAuth {
  const redirect = new URL("/api/auth/callback", origin).href;
  return {
    authorizationUrl({ state, challenge, nonce }) {
      const url = new URL(AUTHORIZE);
      url.search = new URLSearchParams({
        client_id: credentials.clientId,
        redirect_uri: redirect,
        response_type: "code",
        scope: "openid email profile",
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: "S256",
      }).toString();
      return url.href;
    },
    async exchange({ code, verifier, nonce }) {
      try {
        const response = await send(TOKEN, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(10_000),
          body: new URLSearchParams({
            client_id: credentials.clientId,
            client_secret: credentials.clientSecret,
            redirect_uri: redirect,
            grant_type: "authorization_code",
            code,
            code_verifier: verifier,
          }),
        });
        if (!response.ok) throw new Error();
        const token = TokenReply.parse(await response.json()).id_token;
        // Google の固定 HTTPS トークン窓口から直接受け取る。ブラウザーから ID トークンを受け取る経路はない。
        const encoded = token.split(".")[1] ?? "";
        const claims = Claims.parse(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")));
        const seconds = Math.floor(now().getTime() / 1000);
        if (
          claims.aud !== credentials.clientId ||
          (claims.azp && claims.azp !== credentials.clientId) ||
          claims.nonce !== nonce ||
          claims.exp <= seconds ||
          claims.iat > seconds + 60 ||
          claims.exp <= claims.iat
        ) {
          throw new Error();
        }
        const email = claims.email?.toLowerCase();
        // Google が現在のメール所有を確認できるアカウントだけを、招待不要の判定に使う。
        const authoritative = email && (email.endsWith("@gmail.com") || claims.hd);
        const verified = claims.email_verified === true || claims.email_verified === "true";
        return {
          sub: claims.sub,
          displayName: claims.name || "プレイヤー",
          adminEmail: authoritative && verified ? email : undefined,
        };
      } catch {
        // 外部応答や認証情報を、例外の本文にも残さない。
        throw new Error("Google ログインを確認できませんでした。");
      }
    },
  };
}

export function createUnconfiguredGoogleAuth(): AuthProvider {
  return {
    mode: "google",
    async authenticate() {
      return null;
    },
  };
}
