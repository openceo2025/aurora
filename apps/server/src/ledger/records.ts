import { CoinEntry, EnergyEntry, type IsoTime, type UserId } from "@aurora/contracts";
import { LedgerError, coinBalance, toSafeInteger, type LedgerEnergyEntry } from "@aurora/core";
import type { Queryable } from "../db/types.ts";

// 移行と別の名前空間。利用者1人の読み出しと追記が同じロックを使う。
export async function lockWallet(tx: Queryable, userId: UserId): Promise<void> {
  await tx.exec("set transaction isolation level read committed");
  await tx.query("select pg_advisory_xact_lock(3003, hashtext($1::text))", [userId]);
}

function timestamp(column: string) {
  return `to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

const ENERGY_COLUMNS = `id, user_id as "userId", kind, milli_energy as "milliEnergy", ref,
  idempotency_key as "idempotencyKey", request, cost_micro_usd as "costMicroUsd",
  related_id as "relatedId", ${timestamp("expires_at")} as "expiresAt", ${timestamp("at")} as at`;

interface EnergyRow {
  costMicroUsd: number | null;
  relatedId: string | null;
  expiresAt: IsoTime | null;
  request: string;
}

export interface StoredEnergy {
  entry: LedgerEnergyEntry;
  request: string;
}

export async function energyHistory(tx: Queryable, userId: UserId): Promise<StoredEnergy[]> {
  const rows = await tx.query<EnergyRow>(
    `select ${ENERGY_COLUMNS} from energy_ledger where user_id = $1 order by position`,
    [userId],
  );
  return rows.map(({ costMicroUsd, expiresAt, relatedId, request, ...row }) => ({
    entry: {
      ...EnergyEntry.parse({
        ...row,
        ...(costMicroUsd !== null && { costMicroUsd }),
        ...(expiresAt !== null && { expiresAt }),
      }),
      ...(relatedId !== null && { relatedId }),
    },
    request,
  }));
}

export function assertSameRequest(prior: string, request: string): void {
  if (prior !== request) throw new LedgerError("idempotency_conflict", "同じ冪等キーに別の操作が指定されました。");
}

export async function appendEnergy(tx: Queryable, entry: LedgerEnergyEntry, request: string): Promise<void> {
  await tx.query(
    `insert into energy_ledger
      (id, user_id, kind, milli_energy, cost_micro_usd, ref, idempotency_key, request, related_id, expires_at, at)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      entry.id,
      entry.userId,
      entry.kind,
      entry.milliEnergy,
      entry.costMicroUsd ?? null,
      entry.ref,
      entry.idempotencyKey,
      request,
      entry.relatedId ?? null,
      entry.expiresAt ?? null,
      entry.at,
    ],
  );
}

export async function findCoin(tx: Queryable, userId: UserId, key: string) {
  const [row] = await tx.query<{ request: string }>(
    `select id, user_id as "userId", kind, coins, ref, idempotency_key as "idempotencyKey",
      ${timestamp("at")} as at, request from coin_ledger where user_id = $1 and idempotency_key = $2`,
    [userId, key],
  );
  return row ? { entry: CoinEntry.parse(row), request: row.request } : undefined;
}

export async function appendCoin(tx: Queryable, entry: CoinEntry, request: string): Promise<void> {
  await tx.query(
    `insert into coin_ledger (id, user_id, kind, coins, ref, idempotency_key, request, at)
      values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [entry.id, entry.userId, entry.kind, entry.coins, entry.ref, entry.idempotencyKey, request, entry.at],
  );
}

export async function readCoins(tx: Queryable, userId: UserId, delta = 0): Promise<number> {
  const [row] = await tx.query<{ total: string }>(
    "select coalesce(sum(coins), 0)::text as total from coin_ledger where user_id = $1",
    [userId],
  );
  if (!row) throw new Error("コイン残高を読み取れませんでした。");
  return coinBalance([{ coins: toSafeInteger(BigInt(row.total)) }], delta);
}
