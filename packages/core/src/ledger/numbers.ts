import { Economy, MicroUsd, type CoinEntry, type IsoTime } from "@aurora/contracts";

const DAY_MS = 86_400_000;
const JAPAN_OFFSET_MS = 9 * 3_600_000;

type LedgerErrorCode =
  | "not_enough_energy"
  | "not_enough_coins"
  | "reservation_not_found"
  | "already_closed"
  | "exceeds_reservation"
  | "idempotency_conflict"
  | "gift_already_granted"
  | "invalid";

export class LedgerError extends Error {
  readonly code: LedgerErrorCode;

  constructor(code: LedgerErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "LedgerError";
  }
}

export function toSafeInteger(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new RangeError("台帳の値が安全に扱える整数の範囲を超えました。");
  return result;
}

export function japanDay(at: IsoTime): string {
  return new Date(Date.parse(at) + JAPAN_OFFSET_MS).toISOString().slice(0, 10);
}

export function japanDayBounds(at: IsoTime): { start: IsoTime; end: IsoTime } {
  const start = Date.parse(japanDay(at) + "T00:00:00.000Z") - JAPAN_OFFSET_MS;
  return { start: new Date(start).toISOString(), end: new Date(start + DAY_MS).toISOString() };
}

/** マイクロ米ドル × ミリ円/米ドル × 倍率‰。円相当の E を整数に切り上げてから milliE に直す。 */
export function priceFromCost(
  costMicroUsd: number,
  economy: Pick<Economy, "milliYenPerUsd" | "markupPermille">,
): number {
  const numerator =
    BigInt(MicroUsd.parse(costMicroUsd)) *
    BigInt(Economy.shape.milliYenPerUsd.parse(economy.milliYenPerUsd)) *
    BigInt(Economy.shape.markupPermille.parse(economy.markupPermille));
  const denominator = 1_000_000_000_000n;
  return toSafeInteger(((numerator + denominator - 1n) / denominator) * 1000n);
}

export function coinBalance(entries: readonly Pick<CoinEntry, "coins">[], change = 0): number {
  const total = entries.reduce((balance, entry) => balance + BigInt(entry.coins), BigInt(change));
  if (total < 0n) throw new LedgerError("not_enough_coins", "コインが足りません。");
  return toSafeInteger(total);
}
