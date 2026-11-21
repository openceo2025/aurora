import { randomUUID } from "node:crypto";
import { IsoTime, type CoinEntry, type Economy, type Event, type UserId } from "@aurora/contracts";
import {
  LedgerError,
  japanDay,
  japanDayBounds,
  projectEnergy,
  toSafeInteger,
  type EnergyDraft,
  type LedgerEnergyEntry,
} from "@aurora/core";
import type { Db, Queryable } from "../db/types.ts";
import { CoinChange, CostCheck, DailyGrantSettings, EnergyChange, IdempotencyKey, LedgerUser } from "./inputs.ts";
import {
  appendCoin,
  appendEnergy,
  assertSameRequest,
  energyHistory,
  findCoin,
  lockWallet,
  readCoins,
} from "./records.ts";

type WalletChanged = Extract<Event, { type: "wallet.changed" }>;

interface LedgerOptions {
  db: Db;
  now?: () => Date;
  /** 渡された接続で出来事を追記し、失敗したら例外を返す。 */
  appendWalletChanged(tx: Queryable, userId: UserId, event: WalletChanged): Promise<void>;
}

const TOPUP_LIFETIME_MS = 180 * 86_400_000;

export function createLedger({ db, now = () => new Date(), appendWalletChanged }: LedgerOptions) {
  function inWallet<T>(id: UserId, fn: (tx: Queryable, userId: UserId, at: IsoTime) => Promise<T>) {
    const userId = LedgerUser.parse(id);
    return db.transaction(async (tx) => {
      await tx.exec("set transaction isolation level read committed");
      await lockWallet(tx, userId);
      return fn(tx, userId, now().toISOString());
    });
  }

  async function saveEnergy(
    tx: Queryable,
    userId: UserId,
    at: IsoTime,
    entries: readonly LedgerEnergyEntry[],
    change?: { entry: LedgerEnergyEntry; request: string },
  ): Promise<LedgerEnergyEntry[]> {
    const state = projectEnergy(change ? [...entries, change.entry] : entries);
    const milliEnergy = state.balance(at);
    const expired = state.expire(at).map((draft): LedgerEnergyEntry => {
      const id = randomUUID();
      return { ...draft, id, userId, at, ref: "expiry", idempotencyKey: `system:expire:${id}` };
    });
    if (change) await appendEnergy(tx, change.entry, change.request);
    for (const entry of expired) await appendEnergy(tx, entry, "");
    if ((change && change.entry.milliEnergy !== 0) || expired.length > 0) {
      await appendWalletChanged(tx, userId, {
        type: "wallet.changed",
        milliEnergy,
        coins: await readCoins(tx, userId),
        reason: change?.entry.kind ?? "expire",
      });
    }
    return expired;
  }

  async function applyEnergy(
    tx: Queryable,
    userId: UserId,
    at: IsoTime,
    key: string,
    input: EnergyChange,
    guard?: (tx: Queryable) => Promise<void>,
  ) {
    const operation = EnergyChange.parse(input);
    const idempotencyKey = IdempotencyKey.parse(key);
    const request = JSON.stringify(operation);
    await guard?.(tx);
    const history = await energyHistory(tx, userId);
    const previous = history.find(({ entry }) => entry.idempotencyKey === idempotencyKey);
    if (previous) {
      assertSameRequest(previous.request, request);
      return previous.entry;
    }

    const entries = history.map(({ entry }) => entry);
    const state = projectEnergy(entries);
    let draft: EnergyDraft;
    let ref: string;
    switch (operation.kind) {
      case "reserve":
        draft = state.reserve(operation.milliEnergy, at);
        ref = operation.ref;
        break;
      case "settle":
      case "release":
        draft =
          operation.kind === "settle"
            ? state.settle(operation.reservationId, operation.actualMilliEnergy, operation.costMicroUsd)
            : state.release(operation.reservationId);
        ref = entries.find(({ id }) => id === operation.reservationId)?.ref ?? "";
        break;
      case "grant_gift":
        if (entries.some(({ kind }) => kind === "grant_gift")) {
          throw new LedgerError("gift_already_granted", "はじめの贈り物は受け取り済みです。");
        }
        draft = operation;
        ref = operation.ref;
        break;
      case "grant_plan":
      case "grant_topup": {
        const lifetime = Date.parse(operation.expiresAt) - Date.parse(at);
        if (lifetime <= 0 || (operation.kind === "grant_topup" && lifetime > TOPUP_LIFETIME_MS)) {
          throw new LedgerError("invalid", "付与の期限が正しくありません。");
        }
        draft = operation;
        ref = operation.ref;
        break;
      }
    }

    const entry: LedgerEnergyEntry = { ...draft, id: randomUUID(), userId, idempotencyKey, ref, at };
    await saveEnergy(tx, userId, at, entries, { entry, request });
    return entry;
  }

  async function applyCoins(tx: Queryable, userId: UserId, at: IsoTime, key: string, input: CoinChange) {
    const operation = CoinChange.parse(input);
    const idempotencyKey = IdempotencyKey.parse(key);
    const request = JSON.stringify(operation);
    const previous = await findCoin(tx, userId, idempotencyKey);
    if (previous) {
      assertSameRequest(previous.request, request);
      return previous.entry;
    }

    const coins = await readCoins(tx, userId, operation.coins);
    const milliEnergy = projectEnergy((await energyHistory(tx, userId)).map(({ entry }) => entry)).balance(at);
    const entry: CoinEntry = { ...operation, id: randomUUID(), userId, idempotencyKey, at };
    await appendCoin(tx, entry, request);
    await appendWalletChanged(tx, userId, { type: "wallet.changed", coins, milliEnergy, reason: entry.kind });
    return entry;
  }

  return {
    async getBalance(id: UserId) {
      return inWallet(id, async (tx, userId, at) => ({
        milliEnergy: projectEnergy((await energyHistory(tx, userId)).map(({ entry }) => entry)).balance(at),
        coins: await readCoins(tx, userId),
      }));
    },

    async changeEnergy(id: UserId, key: string, input: EnergyChange, guard?: (tx: Queryable) => Promise<void>) {
      return inWallet(id, (tx, userId, at) => applyEnergy(tx, userId, at, key, input, guard));
    },

    /** 読み取りコミットのトランザクションを呼び出し側が開始する。 */
    async changeEnergyIn(tx: Queryable, id: UserId, at: IsoTime, key: string, input: EnergyChange) {
      const userId = LedgerUser.parse(id);
      await lockWallet(tx, userId);
      return applyEnergy(tx, userId, IsoTime.parse(at), key, input);
    },

    async grantDailyEnergy(id: UserId, settings: Pick<Economy["free"], "dailyMilliEnergy" | "capMilliEnergy">) {
      const free = DailyGrantSettings.parse(settings);
      return inWallet(id, async (tx, userId, at) => {
        const ref = `daily:${japanDay(at)}`;
        const idempotencyKey = `system:${ref}`;
        const entries = (await energyHistory(tx, userId)).map(({ entry }) => entry);
        const prior = entries.find((entry) => entry.idempotencyKey === idempotencyKey);
        if (prior) return prior;

        const entry: LedgerEnergyEntry = {
          ...projectEnergy(entries).dailyGrant(free),
          id: randomUUID(),
          userId,
          idempotencyKey,
          ref,
          at,
        };
        await saveEnergy(tx, userId, at, entries, { entry, request: JSON.stringify(free) });
        return entry;
      });
    },

    async expireEnergy(id: UserId) {
      return inWallet(id, async (tx, userId, at) =>
        saveEnergy(
          tx,
          userId,
          at,
          (await energyHistory(tx, userId)).map(({ entry }) => entry),
        ),
      );
    },

    async changeCoins(id: UserId, key: string, input: CoinChange) {
      return inWallet(id, (tx, userId, at) => applyCoins(tx, userId, at, key, input));
    },

    async changeCoinsIn(tx: Queryable, id: UserId, at: IsoTime, key: string, input: CoinChange) {
      const userId = LedgerUser.parse(id);
      await lockWallet(tx, userId);
      return applyCoins(tx, userId, at, key, input);
    },

    /** 確定原価に次の見込みを足して判定する。進行中の仕事の原価枠は生成の関門が管理する。 */
    async checkDailyCost(id: UserId, input: CostCheck) {
      const userId = LedgerUser.parse(id);
      const { at, estimatedMicroUsd, userCapMicroUsd, globalCapMicroUsd } = CostCheck.parse(input);
      const { start, end } = japanDayBounds(at);
      const [cost] = await db.query<{ user: string; global: string }>(
        `select coalesce(sum(cost_micro_usd) filter (where user_id = $1), 0)::text as "user",
          coalesce(sum(cost_micro_usd), 0)::text as "global"
          from energy_ledger where kind = 'settle' and at >= $2 and at < $3`,
        [userId, start, end],
      );
      if (!cost) throw new Error("原価の合計を読み取れませんでした。");
      const user = BigInt(cost.user);
      const global = BigInt(cost.global);
      const next = BigInt(estimatedMicroUsd);
      return {
        userSpentMicroUsd: toSafeInteger(user),
        globalSpentMicroUsd: toSafeInteger(global),
        userAllowed: user + next <= BigInt(userCapMicroUsd),
        globalAllowed: global + next <= BigInt(globalCapMicroUsd),
      };
    },
  };
}
