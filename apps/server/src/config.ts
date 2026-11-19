// サーバーの設定。環境変数から読み、zod で検査する。
// 足りない・正しくないときは、変数の「名前」と理由だけを出して止まる。値は、どこにも出さない。
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ConsentVersion, consentPolicy, ProcessingCountries, type ConsentPolicy } from "./auth/consent-config.ts";
import type { GoogleCredentials } from "./auth/google.ts";

export const NODE_ENVS = ["development", "test", "production"] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];
export type AuthMode = "fake" | "google";

const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type DatabaseConfig =
  | { readonly kind: "pg"; readonly url: string }
  /** dir が null のときは、メモリの中だけ（試験用）。 */
  | { readonly kind: "pglite"; readonly dir: string | null };

export interface Config {
  readonly env: NodeEnv;
  readonly host: string;
  readonly port: number;
  readonly authMode: AuthMode;
  readonly google?: GoogleCredentials;
  readonly adminEmails: readonly string[];
  readonly consent: ConsentPolicy;
  readonly database: DatabaseConfig;
  readonly sessionSecret: string;
  readonly publicOrigin: string;
  readonly logLevel: LogLevel;
  readonly migrateOnStart: boolean;
}

export interface ConfigProblem {
  readonly name: string;
  readonly reason: string;
}

export class ConfigError extends Error {
  readonly problems: readonly ConfigProblem[];

  constructor(problems: readonly ConfigProblem[]) {
    super(
      [
        "設定が足りないか、正しくありません（値は表示しません）。",
        ...problems.map((problem) => `  - ${problem.name}：${problem.reason}`),
      ].join("\n"),
    );
    this.name = "ConfigError";
    this.problems = problems;
  }
}

const flag = z.enum(["true", "false", "1", "0"]).transform((value) => value === "true" || value === "1");

const RawEnv = z.object({
  NODE_ENV: z.enum(NODE_ENVS).default("development"),
  HOST: z.string().min(1).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  AUTH_MODE: z.enum(["fake", "google"]).optional(),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//)
    .optional(),
  PGLITE_DIR: z.string().min(1).optional(),
  SESSION_SECRET: z.string().min(32).optional(),
  PUBLIC_ORIGIN: z.url().optional(),
  GOOGLE_CLIENT_ID: z.string().trim().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().min(1).optional(),
  ADMIN_EMAILS: z
    .string()
    .transform((value) => value.split(",").map((email) => email.trim().toLowerCase()))
    .pipe(z.array(z.email()).max(100))
    .optional(),
  CONSENT_VERSION: ConsentVersion.optional(),
  PROCESSING_COUNTRIES: z
    .string()
    .transform((value) => value.split(","))
    .pipe(ProcessingCountries)
    .optional(),
  LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  MIGRATE_ON_START: flag.optional(),
});

/** 本番で、必ず自分で決めなければならない変数。 */
const REQUIRED_IN_PRODUCTION = ["DATABASE_URL", "SESSION_SECRET", "PUBLIC_ORIGIN", "AUTH_MODE"] as const;

const DEFAULT_PGLITE_DIR = fileURLToPath(new URL("../.data/pglite", import.meta.url));
const DEFAULT_PUBLIC_ORIGIN = "http://localhost:5273";

function describeIssue(issue: z.core.$ZodIssue, present: (name: string) => boolean): ConfigProblem {
  const name = String(issue.path[0] ?? "（環境変数）");
  switch (issue.code) {
    case "invalid_type":
      return { name, reason: present(name) ? "形が正しくありません" : "必要です" };
    case "too_small":
      return {
        name,
        reason:
          issue.origin === "string" ? `${issue.minimum}文字以上にしてください` : `${issue.minimum}以上にしてください`,
      };
    case "too_big":
      return {
        name,
        reason:
          issue.origin === "string" ? `${issue.maximum}文字以下にしてください` : `${issue.maximum}以下にしてください`,
      };
    case "invalid_value":
      return { name, reason: `使える値ではありません（使える値：${issue.values.join("、")}）` };
    case "invalid_format":
      return { name, reason: "形式が正しくありません" };
    case "custom":
      return { name, reason: issue.message };
    default:
      return { name, reason: "正しくありません" };
  }
}

function defaultRandomSecret(): string {
  return randomBytes(32).toString("hex");
}

export type EnvSource = Readonly<Record<string, string | undefined>>;

export function loadConfig(env: EnvSource, options: { readonly randomSecret?: () => string } = {}): Config {
  // 空の値（.env の「NAME=」だけの行）は、設定していないものとして扱う。
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && value !== "") cleaned[key] = value;
  }
  const present = (name: string) => cleaned[name] !== undefined;

  const problems: ConfigProblem[] = [];
  const parsed = RawEnv.safeParse(cleaned);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) problems.push(describeIssue(issue, present));
  }

  if (cleaned.NODE_ENV === "production") {
    for (const name of REQUIRED_IN_PRODUCTION) {
      if (!present(name) && !problems.some((problem) => problem.name === name)) {
        problems.push({ name, reason: "必要です（本番の設定では省けません）" });
      }
    }
    if (cleaned.AUTH_MODE === "fake") {
      problems.push({ name: "AUTH_MODE", reason: "本番の設定では、偽の認証（fake）を使えません" });
    }
  }

  if (cleaned.AUTH_MODE === "google") {
    for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "CONSENT_VERSION", "PROCESSING_COUNTRIES"]) {
      if (!present(name)) problems.push({ name, reason: "必要です（Google ログインを使う場合）" });
    }
  }

  let publicOrigin = DEFAULT_PUBLIC_ORIGIN;
  if (cleaned.PUBLIC_ORIGIN !== undefined && !problems.some((problem) => problem.name === "PUBLIC_ORIGIN")) {
    const url = new URL(cleaned.PUBLIC_ORIGIN);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      problems.push({ name: "PUBLIC_ORIGIN", reason: "https:// か http:// で始めてください" });
    } else if (cleaned.NODE_ENV === "production" && url.protocol !== "https:") {
      problems.push({ name: "PUBLIC_ORIGIN", reason: "本番の設定では、https:// で始めてください" });
    } else if (
      cleaned.AUTH_MODE === "google" &&
      url.protocol !== "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      problems.push({
        name: "PUBLIC_ORIGIN",
        reason: "Google ログインは https:// またはローカルホストで使ってください",
      });
    } else if (url.pathname !== "/" || url.search !== "" || url.hash !== "" || url.username || url.password) {
      problems.push({
        name: "PUBLIC_ORIGIN",
        reason: "https://example.test のように、道筋や問い合わせを付けない形にしてください",
      });
    } else {
      publicOrigin = url.origin;
    }
  }

  if (problems.length > 0 || !parsed.success) throw new ConfigError(problems);

  const raw = parsed.data;
  const nodeEnv = raw.NODE_ENV;

  const database: DatabaseConfig = raw.DATABASE_URL
    ? { kind: "pg", url: raw.DATABASE_URL }
    : { kind: "pglite", dir: raw.PGLITE_DIR ?? (nodeEnv === "development" ? DEFAULT_PGLITE_DIR : null) };

  return {
    env: nodeEnv,
    host: raw.HOST ?? "127.0.0.1",
    port: raw.PORT ?? 4310,
    authMode: raw.AUTH_MODE ?? "fake",
    google:
      raw.GOOGLE_CLIENT_ID && raw.GOOGLE_CLIENT_SECRET
        ? { clientId: raw.GOOGLE_CLIENT_ID, clientSecret: raw.GOOGLE_CLIENT_SECRET }
        : undefined,
    adminEmails: raw.ADMIN_EMAILS ?? [],
    consent: consentPolicy(raw.CONSENT_VERSION, raw.PROCESSING_COUNTRIES),
    database,
    sessionSecret: raw.SESSION_SECRET ?? (options.randomSecret ?? defaultRandomSecret)(),
    publicOrigin,
    logLevel: raw.LOG_LEVEL ?? (nodeEnv === "test" ? "silent" : "info"),
    migrateOnStart: raw.MIGRATE_ON_START ?? nodeEnv !== "production",
  };
}
