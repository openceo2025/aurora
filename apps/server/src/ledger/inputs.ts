import { CoinEntryKind, Coins, Economy, IsoTime, MicroUsd, MilliEnergy, UserId } from "@aurora/contracts";
import { z } from "zod";

const ref = z.string().min(1);
const energyGrant = { ref, milliEnergy: MilliEnergy.positive() };
const expiringGrant = { ...energyGrant, expiresAt: IsoTime.transform((value) => new Date(value).toISOString()) };
const reservationId = z.uuid().transform((value) => value.toLowerCase());

export const LedgerUser = UserId.transform((value) => UserId.parse(value.toLowerCase()));
export const IdempotencyKey = z
  .string()
  .min(1)
  .refine((key) => !key.startsWith("system:"), "台帳が発行するキーは指定できません。");

export const EnergyChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("grant_gift"), ...energyGrant }),
  z.object({ kind: z.literal("grant_plan"), ...expiringGrant }),
  z.object({ kind: z.literal("grant_topup"), ...expiringGrant }),
  z.object({ kind: z.literal("reserve"), ref, milliEnergy: MilliEnergy.nonnegative() }),
  z.object({
    kind: z.literal("settle"),
    reservationId,
    actualMilliEnergy: MilliEnergy.nonnegative(),
    costMicroUsd: MicroUsd,
  }),
  z.object({ kind: z.literal("release"), reservationId }),
]);
export type EnergyChange = z.input<typeof EnergyChange>;

export const CoinChange = z.object({ kind: CoinEntryKind, ref, coins: Coins }).refine(({ kind, coins }) => {
  if (kind === "adjust") return coins !== 0;
  if (kind === "spend" || kind === "plaza_buy") return coins < 0;
  return coins > 0;
}, "コインの増減が取引の種類と合いません。");
export type CoinChange = z.input<typeof CoinChange>;

export const DailyGrantSettings = Economy.shape.free.pick({ dailyMilliEnergy: true, capMilliEnergy: true });

export const CostCheck = z.object({
  at: IsoTime,
  estimatedMicroUsd: MicroUsd,
  userCapMicroUsd: MicroUsd,
  globalCapMicroUsd: MicroUsd,
});
export type CostCheck = z.input<typeof CostCheck>;
