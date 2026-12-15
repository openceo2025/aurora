import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import {
  StaffRunId,
  StaffWorkId,
  UserId,
  WorldView,
  type Ports,
  type StaffLogEntry,
  type TextPort,
  type Usage,
} from "@aurora/contracts";
import { z } from "zod";
import { buildApp } from "../app.ts";
import { createFakeAuth, DEV_USER_HEADER } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { appendEvent } from "../events/store.ts";
import { createGateway } from "../gateway/index.ts";
import { failureDetail } from "../harbour/live-harbour.ts";
import { createLedger } from "../ledger/index.ts";
import { ProviderRejected } from "../providers/errors.ts";
import { failureOf, type Failure } from "../providers/failure.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createHousePorts, type HouseOptions } from "../providers/house.ts";
import { createStaff, localStaffModel, staffLimits } from "./index.ts";
import { messagesFor } from "./records.ts";
import { checkedCalls } from "./request.ts";
import { openBrowserTrials, type TrialRunner } from "./trial-browser.ts";
import { stillNotes } from "./trial.ts";

/** 試しの頼み（既定）。文書を作り、読み直して直すことを含む。 */
export const trialAsk = "港の朝市の案内を作ってください。書いたら読み直して、直すところを直してから報告してください。";
/** `--game` の頼み。スマホで遊べるゲームを1つ作る（T-118）。 */
export const gameAsk =
  "スマホで遊べる、小さなゲームを1つ作ってください。できたら自分で読み直し、直すところを直してから報告してください。";

const required = ["TEXT_HOUSE_API_KEY", "TEXT_HOUSE_MODEL"] as const;

/**
 * `--games` の10の頼み（T-122）。ゲームとアプリ。最初に届いたものが、そのまま遊べる・使えるかを見る。
 * 1つ目は T-121 で魚が1ぴきしか出なかった頼み。
 */
export const gameAsks = [
  "ねこが魚をつかまえる、小さなゲームを作って。指で遊べるようにして",
  "落ちてくるブロックをよけるゲームを作って",
  "タップでジャンプして、穴を飛びこえて進むゲームを作って",
  "神経衰弱のカードゲームを作って。16枚で",
  "1分間で、出てきたもぐらをたたくゲームを作って",
  "指でボールをはじいて、ブロックをくずすゲームを作って",
  "買い物リストのアプリを作って。書いたものは次に開いても残るように",
  "毎日の水を飲んだ回数を数えるアプリを作って",
  "3分と5分が選べる、キッチンタイマーを作って",
  "今日の気分を絵文字で記録して、1週間ぶん見られるアプリを作って",
] as const;

export interface AgentTrialOptions {
  request?: HouseOptions["request"];
  /** 全文を書く場所。既定はリポジトリの `.data/evals`（Git に入らない）。 */
  folder?: string;
  now?: () => Date;
  pollMs?: number;
  timeoutMs?: number;
  /** 控えのモデルを標準にして試す（比べるため。控えへの切り替えはしない）。 */
  fallback?: boolean;
  /** 文書の代わりに、小さなゲームを頼む（T-118）。 */
  game?: boolean;
  /** 頼み（T-122）。省くと trialAsk か gameAsk。 */
  ask?: string;
  /** 社員が try_page を呼んだら、このページを本当に動かす（T-122）。省くと、待たずに「確かめられなかった」で進む。 */
  trials?: TrialRunner;
  /** 報告の前の確かめ（T-122）を入れるか。既定は入れる。 */
  checkBeforeReport?: boolean;
  /** 実AIの代わりに使う部品（--mock。外へ通信しない）。渡すと、鍵とモデルの設定は要らない。 */
  text?: TextPort;
  /** 全文と作ったものの名前（既定は agent-<時刻>）。 */
  name?: string;
}

/** 呼び出しで起きた失敗。中身（指示・応答・URL・鍵）は入れない。 */
export interface AgentFailure {
  /** refused：処理の前に断った、malformed：応答が読めない、timeout：時間切れ、unknown：その他。 */
  kind: Failure;
  /** 中身を含まない理由の符号（http_500、network、bad_tool_call など）。 */
  detail: string;
}

export interface AgentTrialSummary {
  models: { standard: string; fallback: string | null };
  /** 頼みの状態。時間内に終わらなければ working。 */
  state: string;
  stopReason: string | null;
  failure: string | null;
  /** 社員の返事の数（モデルの呼び出しの結果を受け取った数）。 */
  calls: number;
  /** 道具ごとの、通った数と失敗を返した数。 */
  tools: Record<string, { ok: number; failed: number }>;
  /** 社員が道具に添えた一言の数（T-099）。中身は出さない。 */
  thoughts: number;
  /** 社員が質問をしたか（T-099）。中身は出さない。 */
  asked: boolean;
  /** 書いたファイルを、そのあと読み直したか。 */
  readAfterWrite: boolean;
  /** 読み直したあと、同じファイルを直したか（edit_file か、書き直し）。 */
  edited: boolean;
  files: number;
  fileChars: number;
  versions: number;
  replyChars: number;
  costMicroUsd: number;
  inputTokens: number;
  outputTokens: number;
  /** 呼び出しごとの入力トークン（発言が増えるにつれての伸び方を見る）。 */
  inputByCall: number[];
  /** 呼び出しごとの出力トークン。上限（replyTokenLimit）に届いていたら、途中で切れている。 */
  outputByCall: number[];
  /** 呼び出しごとの時間（ミリ秒）。 */
  msByCall: number[];
  attempts: number;
  fallbacks: number;
  jobs: number;
  reserves: number;
  settles: number;
  /** 予約が戻った回数（呼び出しに失敗したとき）。 */
  returns: number;
  failures: AgentFailure[];
  /** 頼んでから、最初の返事が届くまで。 */
  firstReplyMs: number | null;
  totalMs: number;
  /** 動かして確かめた回（T-122）。tried：様子が返った、errors：エラーが出た、still：止まって見えた。 */
  trials: { asked: number; tried: number; errors: number; still: number };
  /** 報告の前の確かめを渡したか（T-122）。 */
  checked: boolean;
}

interface CallRecord {
  usage: Usage[];
  ms: number[];
  failures: AgentFailure[];
  firstReply?: number;
}

/** 文章の呼び出しを包み、使った量、時間、失敗を残す。呼び出しの結果は変えない。 */
function watch(port: TextPort, record: CallRecord) {
  const text: TextPort = {
    async *stream(input, context) {
      const began = performance.now();
      try {
        for await (const chunk of port.stream(input, context)) {
          if (chunk.type === "done") {
            record.usage.push(chunk.usage);
            record.ms.push(Math.round(performance.now() - began));
            record.firstReply ??= performance.now();
          }
          yield chunk;
        }
      } catch (error) {
        record.failures.push({ kind: failureOf(error, context.signal), detail: failureDetail(error) });
        throw error;
      }
    },
  };
  return text;
}

const Step = z.object({ tool: z.string(), path: z.string().nullable(), ok: z.boolean(), content: z.string() });
type Step = z.infer<typeof Step>;

/** 書いたファイル（どれでもよい）を、そのあと読み直したか、さらにそのあと同じファイルを直したか。 */
export function reviewed(steps: readonly Omit<Step, "content">[]) {
  let readAfterWrite = false;
  let edited = false;
  steps.forEach(({ tool, path: target, ok }, wrote) => {
    if (tool !== "write_file" || !ok) return;
    const read = steps.findIndex(
      (step, index) => index > wrote && step.tool === "read_file" && step.ok && step.path === target,
    );
    if (read === -1) return;
    readAfterWrite = true;
    edited ||= steps.some(
      (step, index) =>
        index > read && step.ok && step.path === target && (step.tool === "edit_file" || step.tool === "write_file"),
    );
  });
  return { readAfterWrite, edited };
}

/** 作品の中のパスを、このパソコンに書ける形にする（区切りは残し、Windows で使えない字を _ にする）。 */
const localPath = (name: string) =>
  path.join(...name.split("/").map((part) => part.replace(/[<>:"|?*]/gu, "_").replace(/[. ]+$/u, "_")));

/** 起きた順のやりとり（写しの log）を、1つ1行にする。 */
function logLine(entry: StaffLogEntry) {
  switch (entry.kind) {
    case "thought":
      return `一言：${entry.text}`;
    case "tool":
      return `道具：${entry.tool} ${entry.path ?? ""}${entry.ok ? "" : "（失敗）"}`;
    case "said":
      return `利用者のひとこと：${entry.text}`;
    case "question":
      return `質問：${entry.text}（${entry.choices.join("／")}。おすすめ：${entry.recommended}）→ ${entry.answer?.text ?? "答えなし"}`;
    case "trial":
      return `動かす：${entry.path}（版${entry.version}）→ ${entry.state === "tried" ? `エラー${entry.errors}つ` : "確かめられなかった"}`;
  }
}

/**
 * 実AI（DeepInfra）で社員を1回通す。メモリのDBと試験用の利用者で、頼み→道具を使う繰り返し→報告まで進める。
 * Aurora の側の審査はしない（T-095）。鍵、接続先、指示、応答の中身を、例外と出力に含めない。
 */
export async function runAgentTrial(env: NodeJS.ProcessEnv, options: AgentTrialOptions = {}) {
  const missing = options.text ? [] : required.filter((name) => !env[name]?.trim());
  if (missing.length > 0) throw new Error(`必要な設定: ${missing.join(", ")}`);
  const configured = options.text ? "mock" : (env.TEXT_HOUSE_MODEL?.trim() ?? "");
  const spare = env.TEXT_HOUSE_FALLBACK_MODEL?.trim() || undefined;
  if (options.fallback && !spare) throw new Error("必要な設定: TEXT_HOUSE_FALLBACK_MODEL");
  // --fallback では、控えのモデルを標準にして、切り替えずに1回試す。
  const model = options.fallback && spare ? spare : configured;
  const fallbackModel = options.fallback ? undefined : spare;
  const { request, now = () => new Date(), pollMs = 250, timeoutMs = 600_000 } = options;
  const ask = options.ask ?? (options.game ? gameAsk : trialAsk);
  const { trials, checkBeforeReport = true } = options;

  let fallbacks = 0;
  // 模擬の社員（--mock）では、提供元の部品を作らない（鍵と価格表が要らない）。
  const text =
    options.text ??
    (
      await createHousePorts({
        apiKey: env.TEXT_HOUSE_API_KEY?.trim() ?? "",
        model,
        fallbackModel,
        request,
        onFallback: () => {
          fallbacks += 1;
        },
      })
    ).text;
  const refuse: Ports["text"]["premium"] = {
    stream() {
      throw new ProviderRejected(false);
    },
  };
  const record: CallRecord = { usage: [], ms: [], failures: [] };
  const ports: Ports = {
    ...createFakePorts(),
    text: { house: watch(text, record), premium: refuse },
  };

  // 要求ごとの記録は画面に出さない（失敗だけ出す）。
  const config = loadConfig({ NODE_ENV: "development", LOG_LEVEL: "error" });
  const db = await createPgliteDb();
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    const user = UserId.parse(randomUUID());
    const at = now().toISOString();
    await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,'live-agent','試し',$2)", [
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
      // 社員の呼び出しは無料（予約0E）。原価は台帳に記録し、1回0.01ドル、この流し全体で0.1ドルを上限にする。
      quote: () => ({
        estimateMicroUsd: 10_000,
        reserveMilliEnergy: 0,
        userCapMicroUsd: 100_000,
        globalCapMicroUsd: 100_000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
      canRun: (id, key) => staff.canRun(id, key),
      async appendOutcome() {},
      // 長いファイルを書く1回が、既定の2分で切れないようにする。かかった時間は msByCall で見る（T-118）。
      leaseMs: 300_000,
    });
    // 試しでは答える人がいないので、社員が聞いたら待たずにおすすめで進める（T-099）。
    // 動かす部品がなければ、動かして確かめようとしたら待たずに「確かめられなかった」で進める（T-103）。
    const staff = createStaff({
      db,
      generation: gateway,
      storage: ports.storage,
      model,
      now,
      limits: { answerWaitMs: 0, trialWaitMs: trials ? 120_000 : 0 },
      checkBeforeReport,
    });
    const app = await buildApp({
      config,
      db,
      now,
      auth: createFakeAuth(config.env),
      game: {
        commands: staff.commands,
        projection: async (tx, id) => ({ staff: await staff.read(tx, id) }),
      },
    });
    try {
      const headers = { [DEV_USER_HEADER]: user };
      const runId = StaffRunId.parse(randomUUID());
      const workId = StaffWorkId.parse(randomUUID());
      const current = async () => {
        const reply = await app.inject({ method: "GET", url: "/api/view", headers });
        if (reply.statusCode !== 200) throw new Error(`写しを読めませんでした（${reply.statusCode}）。`);
        return WorldView.parse(reply.json()).staff?.runs.find(({ id }) => id === runId);
      };
      const started = performance.now();
      const asked = await app.inject({
        method: "POST",
        url: "/api/command",
        headers,
        payload: {
          commandId: randomUUID(),
          command: { type: "staff.ask", runId, workId, companyId: "studio", text: ask },
        },
      });
      if (asked.statusCode !== 200) throw new Error(`命令が通りませんでした（${asked.statusCode}）。`);

      const until = Date.now() + timeoutMs;
      let run = await current();
      const handled = new Set<number>();
      while (run?.state === "working" && Date.now() <= until) {
        const worked = await gateway.workOne();
        const advanced = await staff.workOne();
        // 動かすのを頼まれた回は、画面の代わりに動かして、結果を返す（T-122）。
        const waiting = trials
          ? run.log.find((entry) => entry.kind === "trial" && entry.state === "running" && !handled.has(entry.trial))
          : undefined;
        if (trials && waiting?.kind === "trial") {
          handled.add(waiting.trial);
          const [page] = await db.query<{ content: string }>(
            "select content from staff_files where user_id = $1 and work_id = $2 and path = $3 and version = $4",
            [user, workId, waiting.path, waiting.version],
          );
          const report = await trials(page?.content ?? "");
          const tried = await app.inject({
            method: "POST",
            url: "/api/command",
            headers,
            payload: {
              commandId: randomUUID(),
              command: { type: "staff.tried", runId, trial: waiting.trial, report },
            },
          });
          if (tried.statusCode !== 200) throw new Error(`動かした結果を渡せませんでした（${tried.statusCode}）。`);
        } else if (!worked && !advanced) await new Promise((resolve) => setTimeout(resolve, pollMs));
        run = await current();
      }
      if (!run) throw new Error("頼みを読み直せませんでした。");
      const totalMs = Math.round(performance.now() - started);

      const steps = z
        .array(Step)
        .parse(
          await db.query(
            `select tool, path, ok, content from staff_messages where user_id = $1 and run_id = $2 and role = 'tool' order by seq`,
            [user, runId],
          ),
        );
      const trialRows = z
        .array(z.object({ state: z.string(), errors: z.number().nullable(), result: z.string().nullable() }))
        .parse(
          await db.query(
            "select state, errors, result from staff_trials where user_id = $1 and run_id = $2 order by trial",
            [user, runId],
          ),
        );
      const messages = await messagesFor(db, user, runId);
      const madeCalls = messages.filter(({ role }) => role === "assistant").length;
      // 最後の返事（報告）のあとに呼び出しはないので、それまでの呼び出しに確かめを渡したかを見る。
      const checked = checkedCalls(messages).some((call) => call <= madeCalls);
      const tools: AgentTrialSummary["tools"] = {};
      for (const { tool, ok } of steps) {
        const entry = (tools[tool] ??= { ok: 0, failed: 0 });
        if (ok) entry.ok += 1;
        else entry.failed += 1;
      }
      const files = z.array(z.object({ path: z.string(), version: z.number(), content: z.string() })).parse(
        await db.query(
          `select distinct on (path) path, version, content from staff_files where user_id = $1 and work_id = $2
             order by path, version desc`,
          [user, workId],
        ),
      );
      const count = async (sql: string) => {
        const [row] = await db.query<{ n: string }>(`select count(*)::text as n from (${sql}) t`, [user]);
        return Number(row?.n);
      };
      const jobs = await db.query<{ cost: string; attempts: number }>(
        `select charged_micro_usd::text as cost, attempts from generation_jobs where user_id = $1`,
        [user],
      );
      const summary: AgentTrialSummary = {
        models: { standard: model, fallback: fallbackModel ?? null },
        state: run.state,
        stopReason: run.stopReason ?? null,
        failure: run.failure ?? null,
        calls: await count(`select 1 from staff_messages where user_id = $1 and role = 'assistant'`),
        tools,
        thoughts: run.log.filter(({ kind }) => kind === "thought").length,
        asked: run.log.some(({ kind }) => kind === "question"),
        ...reviewed(steps),
        files: files.length,
        fileChars: files.reduce((sum, { content }) => sum + Array.from(content).length, 0),
        versions: await count("select 1 from staff_files where user_id = $1"),
        replyChars: Array.from(run.reply).length,
        costMicroUsd: jobs.reduce((sum, { cost }) => sum + Number(cost), 0),
        inputTokens: record.usage.reduce((sum, { inputTokens = 0 }) => sum + inputTokens, 0),
        outputTokens: record.usage.reduce((sum, { outputTokens = 0 }) => sum + outputTokens, 0),
        inputByCall: record.usage.map(({ inputTokens = 0 }) => inputTokens),
        outputByCall: record.usage.map(({ outputTokens = 0 }) => outputTokens),
        msByCall: record.ms,
        attempts: jobs.reduce((sum, { attempts }) => sum + attempts, 0),
        fallbacks,
        jobs: jobs.length,
        reserves: await count("select 1 from energy_ledger where user_id = $1 and kind = 'reserve'"),
        settles: await count("select 1 from energy_ledger where user_id = $1 and kind = 'settle'"),
        returns: await count("select 1 from energy_ledger where user_id = $1 and kind = 'release'"),
        failures: record.failures,
        firstReplyMs: record.firstReply === undefined ? null : Math.round(record.firstReply - started),
        totalMs,
        trials: {
          asked: trialRows.length,
          tried: trialRows.filter(({ state }) => state === "tried").length,
          errors: trialRows.filter(({ errors }) => (errors ?? 0) > 0).length,
          still: trialRows.filter(({ result }) => Object.values(stillNotes).some((note) => result?.includes(note)))
            .length,
        },
        checked,
      };

      const folder =
        options.folder ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.data/evals");
      await mkdir(folder, { recursive: true });
      const works = path.join(folder, options.name ?? `agent-${now().toISOString().replace(/[:.]/g, "-")}`);
      const file = `${works}.md`;
      await writeFile(
        file,
        [
          `# 社員の頼み（実AI）`,
          ``,
          `- 頼み：${ask}`,
          "```json",
          JSON.stringify(summary, null, 2),
          "```",
          ``,
          `## 使った道具`,
          ``,
          ...steps.map(
            ({ tool, path: touched, ok, content }, index) =>
              `${index + 1}. ${tool} ${touched ?? ""}${ok ? "" : `（失敗：${content}）`}`,
          ),
          ``,
          `## 動かした結果（社員に返した文）`,
          ``,
          ...(trialRows.length === 0
            ? ["（動かしていません）", ""]
            : trialRows.flatMap(({ state, result }, index) => [
                `### ${index + 1}回目（${state}）`,
                ``,
                "```text",
                result ?? "（結果なし）",
                "```",
                ``,
              ])),
          `## やりとり（起きた順）`,
          ``,
          ...run.log.map((entry) => `- ${logLine(entry).replace(/\s+/gu, " ")}`),
          ``,
          `## 報告`,
          ``,
          run.reply || "（報告なし）",
          ``,
          ...files.flatMap(({ path: name, version, content }) => [`## ${name}（版${version}）`, ``, content, ``]),
        ].join("\n"),
        "utf8",
      );
      // 作ったものを、そのまま開けるように、元の名前でも書き出す。書けない名前でも、中身は全文のファイルに残る。
      let unsaved = 0;
      for (const { path: name, content } of files) {
        const target = path.join(works, localPath(name));
        try {
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, content, "utf8");
        } catch {
          unsaved += 1;
        }
      }
      return { summary, file, works, unsaved };
    } finally {
      await app.close();
    }
  } finally {
    await db.close();
  }
}

/** 社員が、頼みからファイルを作り、自分で読み直して直し、報告して終わったか。呼び出しは二重にならず、予約は確定したか。 */
export function agentPassed(summary: AgentTrialSummary) {
  return (
    summary.state === "done" &&
    (summary.tools.write_file?.ok ?? 0) >= 1 &&
    summary.readAfterWrite &&
    summary.edited &&
    summary.replyChars > 0 &&
    summary.jobs === summary.calls &&
    summary.reserves === summary.jobs &&
    summary.settles === summary.jobs &&
    summary.returns === 0
  );
}

export interface GamesOptions extends AgentTrialOptions {
  /** この票の前の働き方（途中の様子を渡さない、報告の前の確かめをしない）で頼む。 */
  before?: boolean;
  /** 全部で使ってよい原価（マイクロドル）。次の頼みが1回の上限まで使うと超えるなら、頼まない。 */
  budgetMicroUsd?: number;
  /** 頼む番号（1から）。省くと全部。 */
  only?: readonly number[];
  /** ページを動かす部品を開く（既定は手元の Chrome）。 */
  openTrials?: () => Promise<{ run: TrialRunner; close: () => Promise<void> }>;
}

/** --games の1つの頼みの結果。中身（頼み・報告・ファイル）は入れない。 */
export interface GameRow {
  number: number;
  state: string;
  calls: number;
  costMicroUsd: number;
  trials: AgentTrialSummary["trials"];
  checked: boolean;
  totalMs: number;
}

/**
 * 10の頼み（gameAsks）を、実AIの社員に順に頼む（T-122）。社員が動かすと、手元の Chrome で本当に動かす。
 * 1つごとの全文と作ったものを `games-<時刻>/<番号>` に残し、表を `games-<時刻>/summary.md` に書く。
 * 最初から遊べたかは、人が遊んで決める（ここでは決めない）。
 */
export async function runGames(env: NodeJS.ProcessEnv, options: GamesOptions = {}) {
  const {
    before = false,
    budgetMicroUsd = 500_000,
    only,
    openTrials = openBrowserTrials,
    now = () => new Date(),
  } = options;
  const base = options.folder ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../.data/evals");
  const folder = path.join(base, `games-${now().toISOString().replace(/[:.]/g, "-")}${before ? "-before" : ""}`);
  await mkdir(folder, { recursive: true });
  const browser = await openTrials();
  // 前の働き方では、途中の様子を渡さない（この票の前の画面と同じ形にする）。
  const trials: TrialRunner = async (html) => {
    const report = await browser.run(html);
    if (!before || !report.screens) return report;
    const { moments: _dropped, ...screens } = report.screens;
    return { ...report, screens };
  };
  const rows: GameRow[] = [];
  let spent = 0;
  try {
    for (const [index, ask] of gameAsks.entries()) {
      const number = index + 1;
      if (only && !only.includes(number)) continue;
      if (spent + staffLimits.costMicroUsd > budgetMicroUsd) break;
      const { summary } = await runAgentTrial(env, {
        ...options,
        ask,
        trials,
        checkBeforeReport: !before,
        folder,
        name: String(number).padStart(2, "0"),
      });
      spent += summary.costMicroUsd;
      rows.push({
        number,
        state: summary.state,
        calls: summary.calls,
        costMicroUsd: summary.costMicroUsd,
        trials: summary.trials,
        checked: summary.checked,
        totalMs: summary.totalMs,
      });
    }
  } finally {
    await browser.close();
  }
  const file = path.join(folder, "summary.md");
  await writeFile(
    file,
    [
      `# 10種類の頼み（${before ? "この票の前の働き方" : "T-122 の働き方"}）`,
      ``,
      `- 原価の合計：${spent}マイクロドル（上限 ${budgetMicroUsd}）`,
      `- 最初から遊べたか：人が遊んで、下の表の「遊べた」に書く。`,
      ``,
      `| # | 頼み | 状態 | 呼び出し | 動かした | エラー | 止まって見えた | 確かめ | 秒 | 遊べた |`,
      `|---|---|---|---|---|---|---|---|---|---|`,
      ...rows.map(
        (row) =>
          `| ${row.number} | ${gameAsks[row.number - 1]} | ${row.state} | ${row.calls} | ${row.trials.tried}/${row.trials.asked} | ${row.trials.errors} | ${row.trials.still} | ${row.checked ? "あり" : "なし"} | ${Math.round(row.totalMs / 1000)} |  |`,
      ),
      ``,
    ].join("\n"),
    "utf8",
  );
  return { rows, spent, folder, file };
}

/** 引数の `--name=値` を読む。 */
const value = (args: readonly string[], name: string) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);

/** 命令の入口。終わりの符号（0：合格、1：不合格か実行しなかった）を返す。 */
export async function main(args: readonly string[], env: NodeJS.ProcessEnv, options: GamesOptions = {}) {
  const mock = args.includes("--mock");
  if (!args.includes("--run") && !mock) {
    console.error("オーナーが実接続を了承した場合のみ --run を指定してください。");
    return 1;
  }
  // --mock は、実AIの代わりに模擬の社員を使う（外へ通信しない。手元の Chrome で動かすところを確かめる）。
  const text = mock ? localStaffModel() : options.text;
  if (args.includes("--games")) {
    const budget = Number(value(args, "budget") ?? "0.5");
    if (!Number.isFinite(budget) || budget <= 0) {
      console.error("--budget は、ドルの正の数にしてください（例：--budget=0.3）。");
      return 1;
    }
    const only = value(args, "only")
      ?.split(",")
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= gameAsks.length);
    const { rows, spent, folder } = await runGames(env, {
      ...options,
      ...(text ? { text } : {}),
      before: args.includes("--before"),
      budgetMicroUsd: Math.round(budget * 1_000_000),
      ...(only?.length ? { only } : {}),
    });
    console.log(JSON.stringify({ spentMicroUsd: spent, rows }, null, 2));
    console.log(`全文と作ったもの: ${path.relative(process.cwd(), folder)}`);
    const wanted = only?.length ? only.length : gameAsks.length;
    return rows.length === wanted && rows.every(({ state }) => state === "done") ? 0 : 1;
  }
  const { summary, file, works, unsaved } = await runAgentTrial(env, {
    ...options,
    ...(text ? { text } : {}),
    fallback: args.includes("--fallback"),
    game: args.includes("--game"),
  });
  console.log(JSON.stringify(summary, null, 2));
  console.log(`全文: ${path.relative(process.cwd(), file)}`);
  if (summary.files > unsaved) console.log(`作ったもの: ${path.relative(process.cwd(), works)}`);
  if (unsaved > 0) console.log(`元の名前で書けなかったファイル: ${unsaved}（中身は全文にあります）`);
  return agentPassed(summary) ? 0 : 1;
}

if (import.meta.main) {
  main(process.argv.slice(2), process.env).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      const known =
        error instanceof Error &&
        /^(必要な設定|命令が通り|写しを読め|頼みを読み直せ|動かした結果を)/.test(error.message);
      console.error(known ? error.message : "社員の頼みを通せませんでした。設定と価格表を確かめてください。");
      process.exitCode = 1;
    },
  );
}
