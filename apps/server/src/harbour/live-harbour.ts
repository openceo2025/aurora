import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { HarbourBookId, UserId, WorldView, type Ports } from "@aurora/contracts";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { appendEvent } from "../events/store.ts";
import { createGateway } from "../gateway/index.ts";
import { createLedger } from "../ledger/index.ts";
import { ProviderRejected } from "../providers/errors.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createHousePorts, type HouseOptions } from "../providers/house.ts";
import { createHarbour } from "./index.ts";

/** 試しに頼む一冊。 */
export const trialBrief = "港の灯台守が、嵐の夜に届いた古い手紙を読む短い話。最後は朝の光で終わる。";

const required = ["TEXT_HOUSE_API_KEY", "TEXT_HOUSE_MODEL"] as const;

export interface TrialOptions {
  request?: HouseOptions["request"];
  /** 原稿の全文を書く場所。既定はリポジトリの `.data/evals`（Git に入らない）。 */
  folder?: string;
  now?: () => Date;
  pollMs?: number;
  timeoutMs?: number;
}

export interface TrialSummary {
  models: { standard: string; fallback: string | null; moderation: string };
  /** 原稿ができたあとの本の状態。 */
  drafted: string;
  /** 生成の仕事の結果。失敗なら関門の理由（例：provider_unknown、blocked_content）。 */
  outcome: string;
  /** 刊行と、刊行の再送のあとの状態。 */
  shelved: string;
  /** 書店から読み直した本文が、原稿と同じか。 */
  reread: boolean;
  titleChars: number;
  bodyChars: number;
  costMicroUsd: number;
  attempts: number;
  fallbacks: number;
  jobs: number;
  reserves: number;
  settles: number;
  releases: number;
  milestones: number;
  coins: number;
  draftMs: number;
  totalMs: number;
}

const chars = (text: string) => Array.from(text).length;

/**
 * 実AI（DeepInfra）で港の本を一冊通す。メモリのDBと試験用の利用者で、依頼→原稿→刊行→読み直し→刊行の再送を行う。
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
  const ports: Ports = {
    ...createFakePorts(),
    text: { house: house.text, premium: refuse },
    moderation: house.moderation,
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
      // 原稿は無料（予約0E）。原価は台帳に記録し、一冊0.02ドル、一日0.05ドルを上限にする。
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
    const harbour = createHarbour({ db, ledger, generation: gateway, storage: ports.storage, model, now });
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
      const bookId = HarbourBookId.parse(randomUUID());
      await post({ type: "harbour.commission", bookId, companyId: "studio", format: "小冊子", brief: trialBrief });

      const until = Date.now() + timeoutMs;
      let book = (await view()).harbour?.books.find(({ id }) => id === bookId);
      while (book?.state === "drafting") {
        if (Date.now() > until) throw new Error("原稿が時間内にできませんでした。");
        const worked = await gateway.workOne();
        const advanced = await harbour.workOne();
        if (!worked && !advanced) await new Promise((resolve) => setTimeout(resolve, pollMs));
        book = (await view()).harbour?.books.find(({ id }) => id === bookId);
      }
      const draftMs = Math.round(performance.now() - started);
      if (!book) throw new Error("本を読み直せませんでした。");
      const draft = book;

      let shelved: string = draft.state;
      let reread = false;
      if (draft.state === "drafted") {
        await post({ type: "harbour.shelve", bookId });
        // 刊行の再送（応答が届かなかったとき）。コインは増えない。
        await post({ type: "harbour.shelve", bookId });
        const again = (await view()).harbour?.books.find(({ id }) => id === bookId);
        shelved = again?.state ?? "missing";
        reread = again?.body === draft.body && again.title === draft.title;
      }

      const count = async (sql: string) => {
        const [row] = await db.query<{ n: string }>(`select count(*)::text as n from (${sql}) t`, [user]);
        return Number(row?.n);
      };
      const [job] = await db.query<{ status: string; code: string | null; cost: string; attempts: number }>(
        `select status, result ->> 'code' as code, charged_micro_usd::text as cost, attempts
         from generation_jobs where user_id = $1`,
        [user],
      );
      const summary: TrialSummary = {
        models: { standard: model, fallback: fallbackModel ?? null, moderation: moderationModel },
        drafted: draft.state,
        outcome: job?.code ?? (job?.status === "done" ? "ok" : (job?.status ?? "none")),
        shelved,
        reread,
        titleChars: chars(draft.title),
        bodyChars: chars(draft.body),
        costMicroUsd: Number(job?.cost ?? 0),
        attempts: job?.attempts ?? 0,
        fallbacks,
        jobs: await count("select 1 from generation_jobs where user_id = $1"),
        reserves: await count("select 1 from energy_ledger where user_id = $1 and kind = 'reserve'"),
        settles: await count("select 1 from energy_ledger where user_id = $1 and kind = 'settle'"),
        releases: await count("select 1 from energy_ledger where user_id = $1 and kind = 'release'"),
        milestones: await count("select 1 from coin_ledger where user_id = $1 and kind = 'milestone'"),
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
          `# 港の一冊（実AI）`,
          ``,
          `- 依頼：${trialBrief}`,
          `- 形式：小冊子`,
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

/** 一冊が、二重にならずに最後まで通ったか。 */
export function trialPassed(summary: TrialSummary) {
  return (
    summary.drafted === "drafted" &&
    summary.shelved === "shelved" &&
    summary.reread &&
    summary.jobs === 1 &&
    summary.reserves === 1 &&
    summary.settles === 1 &&
    summary.releases === 0 &&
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
  console.log(`原稿の全文: ${path.relative(process.cwd(), file)}`);
  if (!trialPassed(summary)) process.exitCode = 1;
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    const known =
      error instanceof Error && /^(必要な設定|原稿が時間内|命令が通り|写しを読め|本を読み直せ)/.test(error.message);
    console.error(known ? error.message : "港の一冊を通せませんでした。設定と価格表を確かめてください。");
    process.exitCode = 1;
  });
}
