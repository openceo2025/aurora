import type { Economy, EnergyEntry, IsoTime } from "@aurora/contracts";
import { LedgerError, toSafeInteger } from "./numbers.ts";

/** 確定・取消は予約、失効は付与元の ID を指す。 */
export type LedgerEnergyEntry = EnergyEntry & { relatedId?: string };
export type EnergyDraft = Pick<LedgerEnergyEntry, "kind" | "milliEnergy" | "costMicroUsd" | "expiresAt" | "relatedId">;

interface Lot {
  id: string;
  daily: boolean;
  expires: number;
  remaining: bigint;
}

interface Allocation {
  lot: Lot;
  amount: bigint;
}

interface Hold {
  amount: bigint;
  allocations: Allocation[];
}

function earlierExpiry(left: Lot, right: Lot): number {
  if (left.expires === right.expires) return 0;
  return left.expires < right.expires ? -1 : 1;
}

function consume(lots: Iterable<Lot>, amount: bigint, at: number): Allocation[] {
  if (amount === 0n) return [];

  const available = Array.from(lots)
    .filter((lot) => lot.expires > at && lot.remaining > 0n)
    .sort(earlierExpiry);
  const allocations: Allocation[] = [];
  for (const lot of available) {
    const used = lot.remaining < amount ? lot.remaining : amount;
    lot.remaining -= used;
    amount -= used;
    allocations.push({ lot, amount: used });
    if (amount === 0n) return allocations;
  }
  throw new LedgerError("not_enough_energy", "エネルギーが足りません。");
}

/** 1人分の記録を追記された順に読む。返す関数はこの時点の写しから次の記録を組み立てる。 */
export function projectEnergy(entries: readonly LedgerEnergyEntry[]) {
  const lots = new Map<string, Lot>();
  const holds = new Map<string, Hold>();
  const closed = new Set<string>();

  function openHold(id: string): Hold {
    if (closed.has(id)) throw new LedgerError("already_closed", "この予約はすでに終了しています。");
    const hold = holds.get(id);
    if (!hold) throw new LedgerError("reservation_not_found", "予約が見つかりません。");
    return hold;
  }

  for (const entry of entries) {
    const amount = BigInt(entry.milliEnergy);
    const at = Date.parse(entry.at);
    switch (entry.kind) {
      case "reserve":
        holds.set(entry.id, { amount: -amount, allocations: consume(lots.values(), -amount, at) });
        break;
      case "settle":
      case "release": {
        const id = entry.relatedId ?? "";
        const hold = openHold(id);
        if (amount < 0n || amount > hold.amount || (entry.kind === "release" && amount !== hold.amount)) {
          throw new LedgerError("invalid", "予約へ戻す記録が正しくありません。");
        }
        let refund = amount;
        // 期限の近い分から実費を引き、余りは元の付与へ戻す。
        for (const { lot, amount: allocated } of hold.allocations.toReversed()) {
          if (refund === 0n) break;
          const returned = refund < allocated ? refund : allocated;
          lot.remaining += returned;
          refund -= returned;
        }
        holds.delete(id);
        closed.add(id);
        break;
      }
      case "expire": {
        const lot = lots.get(entry.relatedId ?? "");
        if (!lot || lot.expires > at || lot.remaining !== -amount || amount >= 0n) {
          throw new LedgerError("invalid", "失効の記録が付与元と合いません。");
        }
        lot.remaining = 0n;
        break;
      }
      default:
        if (amount > 0n) {
          lots.set(entry.id, {
            id: entry.id,
            daily: entry.kind === "grant_daily",
            expires: entry.expiresAt ? Date.parse(entry.expiresAt) : Infinity,
            remaining: amount,
          });
        } else if (amount < 0n) {
          consume(lots.values(), -amount, at);
        }
    }
  }

  function available(at: IsoTime) {
    const time = Date.parse(at);
    let balance = 0n;
    for (const lot of lots.values()) {
      if (time < lot.expires) balance += lot.remaining;
    }
    return balance;
  }

  return {
    balance: (at: IsoTime) => toSafeInteger(available(at)),

    reserve(amount: number, at: IsoTime): EnergyDraft {
      const requested = BigInt(amount);
      if (requested < 0n) throw new LedgerError("invalid", "予約額は0以上で指定してください。");
      if (requested > available(at)) throw new LedgerError("not_enough_energy", "エネルギーが足りません。");
      return { kind: "reserve", milliEnergy: amount === 0 ? 0 : -amount };
    },

    settle(id: string, actualMilliEnergy: number, costMicroUsd: number): EnergyDraft {
      const hold = openHold(id);
      const actual = BigInt(actualMilliEnergy);
      if (actual < 0n || BigInt(costMicroUsd) < 0n) throw new LedgerError("invalid", "実費は0以上で指定してください。");
      if (actual > hold.amount) throw new LedgerError("exceeds_reservation", "実費が予約額を超えています。");
      return {
        kind: "settle",
        milliEnergy: toSafeInteger(hold.amount - actual),
        costMicroUsd,
        relatedId: id,
      };
    },

    release(id: string): EnergyDraft {
      return { kind: "release", milliEnergy: toSafeInteger(openHold(id).amount), relatedId: id };
    },

    expire(at: IsoTime): EnergyDraft[] {
      const time = Date.parse(at);
      return Array.from(lots.values())
        .filter((lot) => lot.expires <= time && lot.remaining > 0n)
        .map((lot) => ({ kind: "expire", milliEnergy: toSafeInteger(-lot.remaining), relatedId: lot.id }));
    },

    dailyGrant(free: Pick<Economy["free"], "dailyMilliEnergy" | "capMilliEnergy">): EnergyDraft {
      let banked = 0n;
      for (const lot of lots.values()) {
        if (lot.daily) banked += lot.remaining;
      }
      for (const { allocations } of holds.values()) {
        for (const { lot, amount } of allocations) {
          if (lot.daily) banked += amount;
        }
      }
      const room = BigInt(free.capMilliEnergy) - banked;
      const daily = BigInt(free.dailyMilliEnergy);
      const amount = room <= 0n ? 0n : room < daily ? room : daily;
      return { kind: "grant_daily", milliEnergy: toSafeInteger(amount) };
    },
  };
}
