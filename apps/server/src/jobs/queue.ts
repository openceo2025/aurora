import { randomUUID } from "node:crypto";
import type { UserId } from "@aurora/contracts";
import { japanDayBounds } from "@aurora/core";
import { z } from "zod";
import type { Db, Queryable } from "../db/types.ts";
import { GenerationError, JobKind, JobRow, type ClaimedJob, type Outcome, type Progress, type Quote } from "./types.ts";

const iso = (column: string) => `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const columns = `id, user_id as "userId", idempotency_key as "idempotencyKey", kind, request,
  request_hash as "requestHash", quote, charged_micro_usd as "costMicroUsd", artifact_key as "artifactKey",
  status, progress, result, attempts, ${iso("deadline")} as deadline, lease_token as "leaseToken",
  ${iso("lease_until")} as "leaseUntil"`;

export const reserveKey = (jobId: string) => `generation:${jobId}:reserve`;
export const settleKey = (jobId: string) => `generation:${jobId}:settle`;
export const releaseKey = (jobId: string) => `generation:${jobId}:release`;

export interface JobSubmission {
  userId: UserId;
  idempotencyKey: string;
  requestHash: string;
  request: string;
  kind: JobKind;
  quote: Quote;
}

interface QueueOptions {
  db: Db;
  now: () => Date;
  leaseMs: number;
  deadlineMs: number;
  concurrency: Record<JobKind, number>;
}

export class LeaseLost extends Error {}

export function createJobQueue({ db, now, leaseMs, deadlineMs, concurrency }: QueueOptions) {
  const limits = z.record(JobKind, z.number().int().positive()).parse(concurrency);
  const lease = z.number().int().min(100).parse(leaseMs);
  const lifetime = z.number().int().positive().parse(deadlineMs);
  const timestamp = () => now().toISOString();

  async function lock(tx: Queryable, scope: number) {
    await tx.exec("set transaction isolation level read committed");
    await tx.query("select pg_advisory_xact_lock(3004, $1::int)", [scope]);
  }

  async function find(tx: Queryable, userId: UserId, key: string) {
    const [row] = await tx.query(`select ${columns} from generation_jobs where user_id = $1 and idempotency_key = $2`, [
      userId,
      key,
    ]);
    return row && JobRow.parse(row);
  }

  async function requireLease(tx: Queryable, job: ClaimedJob, at: string) {
    const [row] = await tx.query(
      "select id from generation_jobs where id = $1 and lease_token = $2 and lease_until > $3 for update",
      [job.id, job.leaseToken, at],
    );
    if (!row) throw new LeaseLost();
  }

  return {
    guard: (tx: Queryable, job: ClaimedJob) => requireLease(tx, job, timestamp()),

    find: (userId: UserId, key: string) => find(db, userId, key),

    async submit(input: JobSubmission): Promise<JobRow> {
      const at = now();
      const time = at.toISOString();
      const [row] = await db.query(
        `insert into generation_jobs
          (id, user_id, idempotency_key, request_hash, kind, request, quote, estimate_micro_usd, artifact_key,
           created_at, deadline, available_at)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$10)
          on conflict (user_id, idempotency_key) do nothing returning ${columns}`,
        [
          randomUUID(),
          input.userId,
          input.idempotencyKey,
          input.requestHash,
          input.kind,
          input.request,
          JSON.stringify(input.quote),
          input.quote.estimateMicroUsd,
          randomUUID(),
          time,
          new Date(at.getTime() + lifetime).toISOString(),
        ],
      );
      const job = row ? JobRow.parse(row) : await find(db, input.userId, input.idempotencyKey);
      if (!job || job.requestHash !== input.requestHash) throw new GenerationError("invalid");
      return job;
    },

    async claim(privateOwner: string, onlyId?: string): Promise<ClaimedJob | undefined> {
      return db.transaction(async (tx) => {
        await lock(tx, 1);
        const at = now();
        const time = at.toISOString();
        const [row] = await tx.query(
          `with next as (
            select j.id from generation_jobs j
            where ((j.status = 'queued' and (j.available_at <= $1 or j.deadline <= $1))
                or (j.status = 'running' and j.lease_until <= $1))
              and ($6::uuid is null or j.id = $6)
              and (j.request not like 'private:%' or j.request = $5 or j.deadline <= $1)
              and (j.deadline <= $1 or (
                select count(*) from generation_jobs active
                where active.kind = j.kind and active.status = 'running' and active.lease_until > $1
              ) < ($2::jsonb ->> j.kind)::int)
            -- 同じ利用者の呼び出しが走っていれば、ほかの利用者の待っている仕事を先に取る（T-104）。
            order by (j.deadline <= $1) desc,
              exists (
                select from generation_jobs mine
                where mine.user_id = j.user_id and mine.status = 'running' and mine.lease_until > $1
              ),
              j.available_at, j.id
            limit 1 for update of j skip locked
          )
          update generation_jobs set status = 'running', attempts = attempts + 1,
            lease_token = $3, lease_until = $4 where id in (select id from next) returning ${columns}`,
          [
            time,
            JSON.stringify(limits),
            randomUUID(),
            new Date(at.getTime() + lease).toISOString(),
            privateOwner,
            onlyId ?? null,
          ],
        );
        if (!row) return undefined;
        const job = JobRow.parse(row);
        if (!job.leaseToken || !job.leaseUntil) throw new LeaseLost();
        return { ...job, leaseToken: job.leaseToken, leaseUntil: job.leaseUntil };
      });
    },

    async holdBudget(job: ClaimedJob): Promise<void> {
      await db.transaction(async (tx) => {
        await lock(tx, 2);
        const at = timestamp();
        await requireLease(tx, job, at);
        const [held] = await tx.query<{ held: boolean }>(
          "select budget_at is not null as held from generation_jobs where id = $1",
          [job.id],
        );
        if (held?.held) return;
        const { start, end } = japanDayBounds(at);
        const [row] = await tx.query<{ own: string; total: string }>(
          `with costs as (
             select user_id, cost_micro_usd as cost from energy_ledger
             where kind = 'settle' and at >= $2 and at < $3
             union all
             select j.user_id, case when j.finished_at is null then greatest(j.estimate_micro_usd, j.charged_micro_usd)
               else j.charged_micro_usd end
             from generation_jobs j
             where j.budget_at is not null and j.id <> $4
               and (j.finished_at is null or (j.finished_at >= $2 and j.finished_at < $3))
               and not exists (
                 select from energy_ledger e where e.user_id = j.user_id and
                   e.idempotency_key = 'generation:' || j.id::text || ':settle'
               )
           )
           select coalesce(sum(cost) filter (where user_id = $1),0)::text as own,
             coalesce(sum(cost),0)::text as total from costs`,
          [job.userId, start, end, job.id],
        );
        if (!row) throw new Error("原価を確認できませんでした。");
        const added = BigInt(job.quote.estimateMicroUsd);
        if (
          BigInt(row.own) + added > BigInt(job.quote.userCapMicroUsd) ||
          BigInt(row.total) + added > BigInt(job.quote.globalCapMicroUsd)
        ) {
          throw new GenerationError("daily_limit");
        }
        await tx.query("update generation_jobs set budget_at = $2 where id = $1", [job.id, at]);
      });
    },

    async beginCall(job: ClaimedJob, kind: JobKind, progress: Progress): Promise<void> {
      await db.transaction(async (tx) => {
        await lock(tx, 3);
        const at = timestamp();
        await requireLease(tx, job, at);
        const [active] = await tx.query<{ count: number }>(
          "select count(*)::int as count from generation_jobs where active_port = $1 and status = 'running' and lease_until > $2",
          [kind, at],
        );
        if (!active || active.count >= limits[kind]) throw new GenerationError("busy");
        await tx.query("update generation_jobs set active_port = $2, progress = $3 where id = $1", [
          job.id,
          kind,
          JSON.stringify(progress),
        ]);
      });
    },
    async checkpoint(job: ClaimedJob, progress: Progress, cost: number): Promise<void> {
      const [row] = await db.query(
        `update generation_jobs set progress = $4, charged_micro_usd = $5, active_port = null
          where id = $1 and lease_token = $2 and lease_until > $3 returning id`,
        [job.id, job.leaseToken, timestamp(), JSON.stringify(progress), cost],
      );
      if (!row) throw new LeaseLost();
    },

    async retry(job: ClaimedJob, delayMs: number, countAttempt = true): Promise<void> {
      const at = now();
      const [row] = await db.query(
        `update generation_jobs set status = 'queued', lease_token = null, lease_until = null, active_port = null, available_at = $4, attempts = attempts - $5
          where id = $1 and lease_token = $2 and lease_until > $3 returning id`,
        [
          job.id,
          job.leaseToken,
          at.toISOString(),
          new Date(at.getTime() + delayMs).toISOString(),
          countAttempt ? 0 : 1,
        ],
      );
      if (!row) throw new LeaseLost();
    },

    async finish(job: ClaimedJob, outcome: Outcome, append: (tx: Queryable) => Promise<void>): Promise<void> {
      await db.transaction(async (tx) => {
        const at = timestamp();
        await requireLease(tx, job, at);
        await append(tx);
        await tx.query(
          `update generation_jobs set status = $2, result = $3, error_code = $4,
            progress = '{}', request = '', active_port = null, lease_token = null, lease_until = null, finished_at = $5 where id = $1`,
          [job.id, outcome.ok ? "done" : "failed", JSON.stringify(outcome), outcome.ok ? null : outcome.code, at],
        );
      });
    },
  };
}
