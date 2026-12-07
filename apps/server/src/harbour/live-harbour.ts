import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { HarbourWorkId, UserId, WorldView, type ModerationPort, type Ports, type TextPort } from "@aurora/contracts";
import { z } from "zod";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { appendEvent } from "../events/store.ts";
import { createGateway } from "../gateway/index.ts";
import { createLedger } from "../ledger/index.ts";
import { ProviderRejected, ProviderUnknown } from "../providers/errors.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createHousePorts, type HouseOptions } from "../providers/house.ts";
import { failureOf, type Failure } from "../providers/moderation-eval.ts";
import { draftRequest } from "./draft.ts";
import { foreignFragments } from "./foreign.ts";
import { createHarbour, loadCrisisText } from "./index.ts";

/** 試しに頼む作品。 */
export const trialBrief = "港の灯台守が、嵐の夜に届いた古い手紙を読む短い話。最後は朝の光で終わる。";

const required = ["TEXT_HOUSE_API_KEY", "TEXT_HOUSE_MODEL"] as const;

export interface TrialOptions {
  request?: HouseOptions["request"];
  /** 文章の全文を書く場所。既定はリポジトリの `.data/evals`（Git に入らない）。 */
  folder?: string;
  now?: () => Date;
  pollMs?: number;
  timeoutMs?: number;
}

/**
 * 止まった段。instructions：依頼の指示の審査、brief：依頼文の審査、writing：文章を書く、review：できた文章の審査。
 */
export type TrialStep = "instructions" | "brief" | "writing" | "review";

/** 審査や文章の呼び出しで起きた失敗。中身（本文・指示・応答・URL・鍵）は入れない（T-089）。 */
export interface TrialFailure {
  step: TrialStep;
  /** T-086 と同じ種類。refused：処理の前に断った、malformed：審査の応答が読めない、timeout：時間切れ、unknown：その他。 */
  kind: Failure;
  /** 中身を含まない詳しさ。接続口の理由（http_500、network、no_text など）、not_json、Zod の符号と項目名など。 */
  detail: string;
}

/** 符号に使える形にする（英数字と_だけ、24字まで）。 */
const token = (text: string) => (/^[A-Za-z0-9_]{1,24}$/.test(text) ? text : "other");

/** 失敗の詳しさ。応答や例外の文言そのものは使わない。 */
export function failureDetail(error: unknown): string {
  if (error instanceof ProviderUnknown) return token(error.reason);
  if (error instanceof ProviderRejected) return error.retryable ? "retryable" : "final";
  if (error instanceof SyntaxError) return "not_json";
  if (error instanceof z.ZodError) {
    return error.issues
      .slice(0, 3)
      .map((issue) => {
        const keys = "keys" in issue && Array.isArray(issue.keys) ? issue.keys.map(String) : issue.path.map(String);
        return [issue.code, ...keys.slice(0, 3)].map(token).join(":");
      })
      .join(",");
  }
  if (error instanceof Error && error.message === "検査結果が届きませんでした。") return "no_decision";
  if (error instanceof Error && error.message === "検査結果の後に余分な応答が届きました。") return "extra_reply";
  return "other";
}

/** 審査と文章の呼び出しを包み、失敗した段と理由を failures に残す。呼び出しの結果は変えない。 */
export function watchFailures(
  ports: { text: TextPort; moderation: ModerationPort },
  request: { system: string; brief: string },
  failures: TrialFailure[],
) {
  const record = (step: TrialStep, error: unknown, signal?: { readonly aborted: boolean }) =>
    failures.push({ step, kind: failureOf(error, signal), detail: failureDetail(error) });
  const stepOf = (text: string | undefined): TrialStep =>
    text === request.system ? "instructions" : text === request.brief ? "brief" : "review";
  const text: TextPort = {
    async *stream(input, context) {
      try {
        yield* ports.text.stream(input, context);
      } catch (error) {
        record("writing", error, context.signal);
        throw error;
      }
    },
  };
  const moderation: ModerationPort = {
    async check(input, context) {
      try {
        return await ports.moderation.check(input, context);
      } catch (error) {
        record(stepOf(input.text), error, context.signal);
        throw error;
      }
    },
  };
  return { text, moderation };
}

export interface TrialSummary {
  models: { standard: string; fallback: string | null; moderation: string };
  /** 文章ができたあとの作品の状態。 */
  drafted: string;
  /** 最後の生成の仕事の結果。失敗なら関門の理由（例：provider_unknown、blocked_content）。 */
  outcome: string;
  /** 街に出したあとと、その再送のあとの状態。 */
  released: string;
  /** 写しから読み直した題と本文が、できた文章と同じか。 */
  reread: boolean;
  titleChars: number;
  bodyChars: number;
  /** 仕上がった文章に残った外国語の断片の数。街に出せる文章なら0。 */
  strays: number;
  /** 外国語の断片のために書き直した回数（0か1）。 */
  rewrites: number;
  /** 生成の仕事すべての原価と、試した回数の合計。 */
  costMicroUsd: number;
  attempts: number;
  fallbacks: number;
  jobs: number;
  reserves: number;
  settles: number;
  /** 予約が戻った回数（生成に失敗したとき）。 */
  returns: number;
  milestones: number;
  /** 審査と文章の呼び出しで起きた失敗（起きた順）。通ったときも、控えに回った断りなどが入ることがある。 */
  failures: TrialFailure[];
  coins: number;
  draftMs: number;
  totalMs: number;
}

const chars = (text: string) => Array.from(text).length;

/**
 * 実AI（DeepInfra）で港の作品を一つ通す。メモリのDBと試験用の利用者で、依頼→文章→街に出す→読み直し→街に出す再送を行う。
 * 審査は DeepInfra の作品審査だけ（OpenAI を呼ばない）。鍵、接続先、指示を、例外と出力に含めない。
 */
export async function runHarbourTrial(env: NodeJS.ProcessEnv, options: TrialOptions = {}) {
  const missing = required.filter((name) => !env[name]?.trim());
  if (missing.length > 0) throw new Error(`必要な設定: ${missing.join(", ")}`);
  const model = env.TEXT_HOUSE_MODEL?.trim() ?? "";
  const fallbackModel = env.TEXT_HOUSE_FALLBACK_MODEL?.trim() || undefined;
  const moderationModel = env.STORY_MODERATION_MODEL?.trim() || model;
  const { request, now = () => new Date(), pollMs = 250, timeoutMs = 180_000 } = options;

  let fallbacks = 0;
  const house = await createHousePorts({
    apiKey: env.TEXT_HOUSE_API_KEY?.trim() ?? "",
    model,
    fallbackModel,
    moderationModel,
    safety: { mode: "deepinfra" },
    request,
    onFallback: () => {
      fallbacks += 1;
    },
  });
  const refuse: Ports["text"]["premium"] = {
    stream() {
      throw new ProviderRejected(false);
    },
  };
  const failures: TrialFailure[] = [];
  const planned = draftRequest({ kind: "text", brief: trialBrief }, model).request;
  const watched = watchFailures(
    house,
    {
      system: planned && "system" in planned ? planned.system : "",
      brief: String(planned && "messages" in planned ? (planned.messages[0]?.content ?? "") : ""),
    },
    failures,
  );
  const ports: Ports = {
    ...createFakePorts(),
    text: { house: watched.text, premium: refuse },
    moderation: watched.moderation,
  };

  // 要求ごとの記録は画面に出さない（失敗だけ出す）。
  const config = loadConfig({ NODE_ENV: "development", LOG_LEVEL: "error" });
  const db = await createPgliteDb();
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    const user = UserId.parse(randomUUID());
    const at = now().toISOString();
    await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,'live-harbour','試し',$2)", [
      user,
      at,
    ]);
    await db.query(
      "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,$4)",
      [user, config.consent.version, config.consent.countries, at],
    );
    const ledger = createLedger({
      db,
      now,
      async appendWalletChanged(tx, id, event) {
        await appendEvent(tx, id, now().toISOString(), event);
      },
    });
    const gateway = createGateway({
      db,
      ports,
      ledger,
      now,
      // 文章は無料（予約0E）。原価は台帳に記録し、一作品0.02ドル、一日0.05ドルを上限にする。
      quote: () => ({
        estimateMicroUsd: 20_000,
        reserveMilliEnergy: 0,
        userCapMicroUsd: 50_000,
        globalCapMicroUsd: 50_000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
      async appendOutcome() {},
    });
    const harbour = createHarbour({
      db,
      ledger,
      generation: gateway,
      storage: ports.storage,
      model,
      crisisText: await loadCrisisText(),
      now,
    });
    const app = await buildApp({
      config,
      db,
      now,
      auth: createFakeAuth(config.env),
      game: {
        commands: harbour.commands,
        projection: async (tx, id) => ({ harbour: await harbour.read(tx, id) }),
      },
    });
    try {
      const headers = { [DEV_USER_HEADER]: user };
      const post = async (command: object) => {
        const reply = await app.inject({
          method: "POST",
          url: "/api/command",
          headers,
          payload: { commandId: randomUUID(), command },
        });
        if (reply.statusCode !== 200) throw new Error(`命令が通りませんでした（${reply.statusCode}）。`);
      };
      const view = async () => {
        const reply = await app.inject({ method: "GET", url: "/api/view", headers });
        if (reply.statusCode !== 200) throw new Error(`写しを読めませんでした（${reply.statusCode}）。`);
        return WorldView.parse(reply.json());
      };
      const started = performance.now();
      const workId = HarbourWorkId.parse(randomUUID());
      await post({ type: "harbour.commission", workId, companyId: "studio", kind: "text", brief: trialBrief });

      const until = Date.now() + timeoutMs;
      let work = (await view()).harbour?.works.find(({ id }) => id === workId);
      while (work?.state === "drafting") {
        if (Date.now() > until) throw new Error("文章が時間内にできませんでした。");
        const worked = await gateway.workOne();
        const advanced = await harbour.workOne();
        if (!worked && !advanced) await new Promise((resolve) => setTimeout(resolve, pollMs));
        work = (await view()).harbour?.works.find(({ id }) => id === workId);
      }
      const draftMs = Math.round(performance.now() - started);
      if (!work) throw new Error("作品を読み直せませんでした。");
      const draft = work;

      let released: string = draft.state;
      let reread = false;
      if (draft.state === "drafted") {
        await post({ type: "harbour.release", workId });
        // 街に出す命令の再送（応答が届かなかったとき）。コインは増えない。
        await post({ type: "harbour.release", workId });
        const again = (await view()).harbour?.works.find(({ id }) => id === workId);
        released = again?.state ?? "missing";
        reread = again?.body === draft.body && again.title === draft.title;
      }

      const count = async (sql: string) => {
        const [row] = await db.query<{ n: string }>(`select count(*)::text as n from (${sql}) t`, [user]);
        return Number(row?.n);
      };
      const jobs = await db.query<{ key: string; status: string; code: string | null; cost: string; attempts: number }>(
        `select idempotency_key as key, status, result ->> 'code' as code, charged_micro_usd::text as cost, attempts
         from generation_jobs where user_id = $1 order by created_at, idempotency_key`,
        [user],
      );
      const job = jobs.at(-1);
      const summary: TrialSummary = {
        models: { standard: model, fallback: fallbackModel ?? null, moderation: moderationModel },
        drafted: draft.state,
        outcome: job?.code ?? (job?.status === "done" ? "ok" : (job?.status ?? "none")),
        released,
        reread,
        titleChars: chars(draft.title),
        bodyChars: chars(draft.body),
        strays: foreignFragments([draft.title, draft.body], trialBrief).length,
        rewrites: jobs.filter(({ key }) => key.endsWith(":rewrite")).length,
        costMicroUsd: jobs.reduce((sum, { cost }) => sum + Number(cost), 0),
        attempts: jobs.reduce((sum, { attempts }) => sum + attempts, 0),
        fallbacks,
        jobs: await count("select 1 from generation_jobs where user_id = $1"),
        reserves: await count("select 1 from energy_ledger where user_id = $1 and kind = 'reserve'"),
        settles: await count("select 1 from energy_ledger where user_id = $1 and kind = 'settle'"),
        returns: await count("select 1 from energy_ledger where user_id = $1 and kind = 'release'"),
        milestones: await count("select 1 from coin_ledger where user_id = $1 and kind = 'milestone'"),
        failures,
        coins: (await view()).wallet.coins,
        draftMs,
        totalMs: Math.round(performance.now() - started),
      };

      const folder =
        options.folder ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.data/evals");
      await mkdir(folder, { recursive: true });
      const file = path.join(folder, `harbour-${now().toISOString().replace(/[:.]/g, "-")}.md`);
      await writeFile(
        file,
        [
          `# 港の作品（実AI）`,
          ``,
          `- 依頼：${trialBrief}`,
          `- 種類：文章`,
          "```json",
          JSON.stringify(summary, null, 2),
          "```",
          ``,
          `## ${draft.title || "（題名なし）"}`,
          ``,
          draft.body || "（本文なし）",
          ``,
        ].join("\n"),
        "utf8",
      );
      return { summary, file };
    } finally {
      await app.close();
    }
  } finally {
    await db.close();
  }
}

/** 作品が、二重にならずに最後まで通ったか。外国語の断片による書き直しは1回まで（仕事は2つまで）。 */
export function trialPassed(summary: TrialSummary) {
  return (
    summary.drafted === "drafted" &&
    summary.released === "released" &&
    summary.reread &&
    summary.strays === 0 &&
    summary.rewrites <= 1 &&
    summary.jobs === 1 + summary.rewrites &&
    summary.reserves === summary.jobs &&
    summary.settles === summary.jobs &&
    summary.returns === 0 &&
    summary.milestones === 1 &&
    summary.coins === 120
  );
}

async function main() {
  if (!process.argv.slice(2).includes("--run")) {
    console.error("オーナーが実接続を了承した場合のみ --run を指定してください。");
    process.exitCode = 1;
    return;
  }
  const { summary, file } = await runHarbourTrial(process.env);
  console.log(JSON.stringify(summary, null, 2));
  console.log(`文章の全文: ${path.relative(process.cwd(), file)}`);
  if (!trialPassed(summary)) process.exitCode = 1;
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const known =
      error instanceof Error && /^(必要な設定|文章が時間内|命令が通り|写しを読め|作品を読み直せ)/.test(error.message);
    console.error(known ? error.message : "港の作品を通せませんでした。設定と価格表を確かめてください。");
    process.exitCode = 1;
  });
}
