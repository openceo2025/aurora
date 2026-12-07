import { createHash } from "node:crypto";
import { deserialize, serialize } from "node:v8";
import { UserId, type Ports } from "@aurora/contracts";
import { LedgerError, priceFromCost, toSafeInteger } from "@aurora/core";
import { z } from "zod";
import type { Db, Queryable } from "../db/types.ts";
import { createJobQueue, LeaseLost, releaseKey, reserveKey, settleKey } from "../jobs/queue.ts";
import {
  GenerationError,
  Quote,
  type ClaimedJob,
  type ErrorCode,
  type JobKind,
  type JobRow,
  Outcome,
} from "../jobs/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { ProviderRejected } from "../providers/errors.ts";
import { createPrivateCalls, privatePrefix } from "./private.ts";
import { executeProvider, validateTextOutput } from "./provider-call.ts";
import { GenerationRequest, ModerationResult, Output, conversationCheck, inputChecks, validMedia } from "./requests.ts";

const maxAttempts = 4;
const encode = (value: unknown) => serialize(value).toString("base64");
const decode = (value: string): unknown => deserialize(Buffer.from(value, "base64"));
const requestKey = z.string().min(1).max(200);
const retryMs = (attempts: number) => Math.min(30_000, 1000 * 2 ** (attempts - 1));
type Ledger = Pick<ReturnType<typeof createLedger>, "changeEnergy">;

export interface GatewayOptions {
  db: Db;
  ports: Ports;
  ledger: Ledger;
  quote(userId: UserId, input: GenerationRequest): Promise<Quote> | Quote;
  isStopped?(kind: JobKind | "all"): boolean;
  canRun?(userId: UserId, idempotencyKey: string): Promise<boolean>;
  inspectMedia?(kind: JobKind, output: Output["content"]): Promise<boolean> | boolean;
  appendOutcome(tx: Queryable, job: { id: string; userId: UserId; kind: JobKind }, outcome: Outcome): Promise<void>;
  now?: () => Date;
  concurrency?: Record<JobKind, number>;
  leaseMs?: number;
  deadlineMs?: number;
}

function publicJob(job: JobRow) {
  return { id: job.id, status: job.status, result: job.result };
}

function ledgerCode(error: LedgerError): ErrorCode {
  return error.code === "not_enough_energy" ? "not_enough_energy" : "invalid";
}

async function beforeTimeout<T>(durationMs: number, action: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timedOut = Promise.withResolvers<never>();
  const timer = setTimeout(() => {
    controller.abort();
    timedOut.reject(new GenerationError("provider_unknown"));
  }, durationMs);
  try {
    return await Promise.race([action(controller.signal), timedOut.promise]);
  } finally {
    clearTimeout(timer);
  }
}

export function createGateway({
  db,
  ports,
  ledger,
  quote,
  appendOutcome,
  isStopped,
  canRun,
  inspectMedia,
  now = () => new Date(),
  concurrency = { text: 4, image: 2, music: 1, speech: 4, video: 1, moderation: 4 },
  leaseMs = 120_000,
  deadlineMs = 900_000,
}: GatewayOptions) {
  const queue = createJobQueue({ db, now, concurrency, leaseMs, deadlineMs });
  const privateCalls = createPrivateCalls(now, deadlineMs);

  function checkStopped(kind: JobKind) {
    if (isStopped?.("all") || isStopped?.(kind) || (kind !== "moderation" && isStopped?.("moderation"))) {
      throw new GenerationError("stopped");
    }
  }

  async function work(job: ClaimedJob): Promise<void> {
    const isPrivate = job.request.startsWith(privatePrefix);
    const privateCall =
      job.request === privateCalls.owner ? privateCalls.get(job.userId, job.idempotencyKey) : undefined;
    let progress = job.progress;
    let cost = job.costMicroUsd;
    const guard = (tx: Queryable) => queue.guard(tx, job);

    async function checkpoint(change: Partial<ClaimedJob["progress"]>) {
      const next = { ...progress, ...change };
      await queue.checkpoint(job, next, cost);
      progress = next;
    }

    async function metered<T>(
      label: string,
      kind: JobKind,
      call: (context: { idempotencyKey: string; signal: AbortSignal }) => Promise<T>,
      collect: (response: T) => { cost: number; change: Partial<ClaimedJob["progress"]> },
    ): Promise<T> {
      checkStopped(kind);
      if (canRun && !(await canRun(job.userId, job.idempotencyKey))) throw new GenerationError("stopped");
      const time = now().getTime();
      if (time >= Date.parse(job.deadline)) throw new GenerationError("expired");
      const remaining = Math.min(Date.parse(job.leaseUntil), Date.parse(job.deadline)) - time;
      if (remaining <= 25) throw new LeaseLost();
      const started = { ...progress, pending: true };
      await queue.beginCall(job, kind, started);
      progress = started;
      let result;
      try {
        const available = Math.min(Date.parse(job.leaseUntil), Date.parse(job.deadline)) - now().getTime();
        if (available <= 25) {
          await checkpoint({ pending: false });
          throw new GenerationError("expired");
        }
        result = await beforeTimeout(available - 20, (signal) =>
          call({
            idempotencyKey: `generation:${job.id}:${label}`,
            signal,
          }),
        );
      } catch (error) {
        if (error instanceof ProviderRejected) await checkpoint({ pending: false });
        throw error;
      }

      const collected = collect(result);
      cost = toSafeInteger(BigInt(cost) + BigInt(collected.cost));
      await checkpoint({ ...collected.change, pending: false });
      if (cost > job.quote.estimateMicroUsd) throw new GenerationError("cost_exceeded");
      return result;
    }

    async function run(): Promise<Outcome> {
      if (progress.pending) throw new GenerationError("provider_unknown");
      if (Date.parse(job.deadline) <= now().getTime()) throw new GenerationError("expired");
      if (job.attempts > maxAttempts) throw new GenerationError("provider_failed");
      if (cost > job.quote.estimateMicroUsd) throw new GenerationError("cost_exceeded");
      checkStopped(job.kind);
      if (canRun && !(await canRun(job.userId, job.idempotencyKey))) throw new GenerationError("stopped");
      await queue.holdBudget(job);
      if (isPrivate && !privateCall) throw new GenerationError("provider_unknown");
      const input = privateCall?.request ?? GenerationRequest.parse(decode(job.request));
      const checks = inputChecks(input);
      for (let index = progress.checked; index < checks.length; index++) {
        const check = checks[index];
        if (!check) break;
        const decision = await metered(
          `input-${index}`,
          "moderation",
          async (ctx) => ModerationResult.parse(await ports.moderation.check(check, ctx)),
          (reply) => ({
            cost: reply.usage.costMicroUsd,
            change:
              reply.allowed && !reply.crisis
                ? { checked: index + 1 }
                : {
                    outcome: { ok: false, code: reply.crisis && isPrivate ? "crisis" : "blocked_content" },
                  },
          }),
        );
        if (!decision.allowed || decision.crisis) throw new GenerationError("blocked_content");
      }
      if (!progress.reservationId) {
        const reservation = await ledger.changeEnergy(
          job.userId,
          reserveKey(job.id),
          {
            kind: "reserve",
            ref: `generation:${job.id}`,
            milliEnergy: job.quote.reserveMilliEnergy,
          },
          guard,
        );
        await checkpoint({ reservationId: reservation.id });
      }
      if (!progress.output) {
        await metered(
          "provider",
          job.kind,
          (ctx) => executeProvider(ports, input, ctx),
          (output) => {
            if (privateCall) privateCall.output = output;
            return { cost: output.cost, change: { output: privateCall ? "memory" : encode(output) } };
          },
        );
      }

      const output = privateCall ? privateCall.output : Output.parse(decode(progress.output ?? ""));
      if (!output) throw new GenerationError("provider_unknown");
      if (!validMedia(input.kind, output)) throw new GenerationError("provider_failed");
      validateTextOutput(input, output);
      if (!progress.approved) {
        if (input.kind === "text" || input.kind === "image") {
          const request =
            input.kind === "text"
              ? { text: output.text, forRelease: false, ...conversationCheck(input) }
              : { image: { bytes: output.content.bytes, mime: output.content.mime }, forRelease: false };
          const decision = await metered(
            "output",
            "moderation",
            async (ctx) => ModerationResult.parse(await ports.moderation.check(request, ctx)),
            (reply) => ({
              cost: reply.usage.costMicroUsd,
              change:
                reply.allowed && !reply.crisis
                  ? { approved: true }
                  : {
                      outcome: { ok: false, code: reply.crisis && isPrivate ? "crisis" : "blocked_content" },
                    },
            }),
          );
          if (!decision.allowed || decision.crisis) throw new GenerationError("blocked_content");
        } else {
          if (input.kind !== "moderation" && inspectMedia && !(await inspectMedia(input.kind, output.content))) {
            throw new GenerationError("blocked_content");
          }
          await checkpoint({ approved: true });
        }
      }

      const { mime, bytes, width, height, seconds } = output.content;
      const billed = job.quote.reserveMilliEnergy === 0 ? 0 : priceFromCost(cost, job.quote);
      if (billed > job.quote.reserveMilliEnergy) throw new GenerationError("cost_exceeded");
      const saved = privateCall
        ? { url: "memory:" + job.artifactKey, sha256: privateCalls.hash(bytes) }
        : await ports.storage.put(job.artifactKey, bytes, mime);
      return { ok: true, artifact: { ...saved, key: job.artifactKey, mime, width, height, seconds } };
    }

    if (!progress.outcome) {
      try {
        await checkpoint({ outcome: Outcome.parse(await run()) });
      } catch (error) {
        if (error instanceof LeaseLost) throw error;
        if (error instanceof GenerationError && error.code === "busy") {
          await queue.retry(job, 250, false);
          return;
        }
        if (progress.outcome) {
          // 検査の否認は、判定と使用量を一緒に記録した時点で確定している。
        } else if (
          !progress.pending &&
          job.attempts < maxAttempts &&
          Date.parse(job.deadline) > now().getTime() &&
          ((error instanceof ProviderRejected && error.retryable) ||
            !(error instanceof GenerationError || error instanceof ProviderRejected || error instanceof LedgerError))
        ) {
          await queue.retry(job, retryMs(job.attempts));
          return;
        } else {
          const code = progress.pending
            ? "provider_unknown"
            : error instanceof GenerationError
              ? error.code
              : error instanceof LedgerError
                ? ledgerCode(error)
                : "provider_failed";
          if (progress.pending) cost = Math.max(cost, job.quote.estimateMicroUsd);
          await checkpoint({ outcome: { ok: false, code }, pending: false });
        }
      }
    }

    const outcome = progress.outcome;
    if (!outcome) throw new Error("生成の結果がありません。");
    const [row] = progress.reservationId
      ? []
      : await db.query<{ id: string }>(
          "select id from energy_ledger where user_id = $1 and idempotency_key = $2 and kind = 'reserve'",
          [job.userId, reserveKey(job.id)],
        );
    const reservationId = progress.reservationId ?? row?.id;
    if (reservationId) {
      if (outcome.ok) {
        await ledger.changeEnergy(
          job.userId,
          settleKey(job.id),
          {
            kind: "settle",
            reservationId,
            costMicroUsd: cost,
            actualMilliEnergy: job.quote.reserveMilliEnergy === 0 ? 0 : priceFromCost(cost, job.quote),
          },
          guard,
        );
      } else {
        await ledger.changeEnergy(job.userId, releaseKey(job.id), { kind: "release", reservationId }, guard);
      }
    }
    await queue.finish(job, outcome, (tx) =>
      isPrivate ? Promise.resolve() : appendOutcome(tx, { id: job.id, userId: job.userId, kind: job.kind }, outcome),
    );
    if (isPrivate && !outcome.ok) privateCalls.delete(job.userId, job.idempotencyKey);
  }

  async function submit(id: UserId, key: string, request: GenerationRequest, privateInput = false) {
    const userId = UserId.parse(UserId.parse(id).toLowerCase());
    const idempotencyKey = requestKey.parse(key);
    const parsed = GenerationRequest.safeParse(request);
    if (!parsed.success) throw new GenerationError("invalid");
    const input = parsed.data;
    const packed = encode(input);
    if (packed.length > 12 * 1024 * 1024) throw new GenerationError("invalid");
    if (privateInput && input.kind !== "text" && input.kind !== "moderation") throw new GenerationError("invalid");
    const requestHash = privateInput ? privateCalls.hash(packed) : createHash("sha256").update(packed).digest("hex");
    if (privateInput) privateCalls.clean();

    const existing = await queue.find(userId, idempotencyKey);
    if (existing) {
      if (existing.requestHash !== requestHash) throw new GenerationError("invalid");
      return publicJob(existing);
    }
    checkStopped(input.kind);
    const estimate = Quote.safeParse(await quote(userId, input));
    if (!estimate.success) throw new GenerationError("invalid");
    if (privateInput) {
      const inMemory = privateCalls.get(userId, idempotencyKey);
      if (inMemory && inMemory.hash !== requestHash) throw new GenerationError("invalid");
      if (!inMemory) privateCalls.put(userId, idempotencyKey, input, requestHash);
    }
    return publicJob(
      await queue.submit({
        userId,
        idempotencyKey,
        requestHash,
        request: privateInput ? privateCalls.owner : packed,
        kind: input.kind,
        quote: estimate.data,
      }),
    );
  }

  return {
    submit: (id: UserId, key: string, request: GenerationRequest) => submit(id, key, request),
    submitPrivate: (id: UserId, key: string, request: GenerationRequest) => submit(id, key, request, true),

    async takePrivateText(id: UserId, key: string) {
      const userId = UserId.parse(UserId.parse(id).toLowerCase());
      const job = await queue.find(userId, key);
      if (!job?.result?.ok || !job.result.artifact.url.startsWith("memory:")) return undefined;
      const value = privateCalls.get(userId, key)?.output?.text;
      privateCalls.delete(userId, key);
      return value;
    },

    async get(id: UserId, key: string) {
      const job = await queue.find(UserId.parse(UserId.parse(id).toLowerCase()), requestKey.parse(key));
      return job && publicJob(job);
    },

    async workOne(onlyId?: string): Promise<boolean> {
      privateCalls.clean();
      const job = await queue.claim(privateCalls.owner, onlyId);
      if (!job) return false;
      try {
        await work(job);
      } catch (error) {
        // 台帳・出来事の一時的な失敗は生成を再実行せず、記録済みの結果から確定する。
        if (!(error instanceof LeaseLost)) {
          try {
            await queue.retry(job, retryMs(job.attempts));
          } catch (retryError) {
            if (!(retryError instanceof LeaseLost)) {
              // eslint-disable-next-line preserve-caught-error -- 記録層の例外に要求本文が含まれることがある。
              throw new Error("生成の再開を記録できませんでした。");
            }
          }
        }
      }
      return true;
    },
  };
}
