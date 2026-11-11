// 台帳の記録。整数だけ、追記だけ。残高は記録の合計で出し、直接書き換えない。
// docs/06-economy.md の8。
import { z } from "zod";
import { Coins, IsoTime, MicroUsd, MilliEnergy } from "./common.ts";
import { UserId } from "./ids.ts";

/**
 * エネルギーの記録の種類。
 * - reserve：外部サービスを呼ぶ前に押さえる（負）。
 * - settle：実費で確定する。予約との差を戻す（0以上）。
 * - release：失敗したので、予約をすべて戻す（正）。
 */
export const EnergyEntryKind = z.enum([
  "grant_gift",
  "grant_daily",
  "grant_plan",
  "grant_topup",
  "reserve",
  "settle",
  "release",
  "expire",
  "refund",
  "adjust",
]);
export type EnergyEntryKind = z.infer<typeof EnergyEntryKind>;

export const EnergyEntry = z.object({
  id: z.uuid(),
  userId: UserId,
  kind: EnergyEntryKind,
  /** 増えるときは正、減るときは負。 */
  milliEnergy: MilliEnergy,
  /** 確定のときの原価。 */
  costMicroUsd: MicroUsd.optional(),
  /** 何のための記録か。例：project:<番号>:step:<名前> */
  ref: z.string(),
  /** 同じキーの記録は、1つしか入らない。 */
  idempotencyKey: z.string(),
  /** 付与した分の期限。買い足しは180日以内。 */
  expiresAt: IsoTime.optional(),
  at: IsoTime,
});
export type EnergyEntry = z.infer<typeof EnergyEntry>;

export const CoinEntryKind = z.enum([
  "market_sale",
  "plaza_sale",
  "milestone",
  "daily_visit",
  "spend",
  "plaza_buy",
  "adjust",
]);
export type CoinEntryKind = z.infer<typeof CoinEntryKind>;

export const CoinEntry = z.object({
  id: z.uuid(),
  userId: UserId,
  kind: CoinEntryKind,
  coins: Coins,
  ref: z.string(),
  idempotencyKey: z.string(),
  at: IsoTime,
});
export type CoinEntry = z.infer<typeof CoinEntry>;
