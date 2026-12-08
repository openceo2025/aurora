import { IsoTime, MicroUsd, MilliEnergy, UserId } from "@aurora/contracts";
import { z } from "zod";

/** moderation は、T-095 より前の記録を読むためだけに残す。新しくは作らない。 */
export const JobKind = z.enum(["text", "image", "music", "speech", "video", "moderation"]);
export type JobKind = z.infer<typeof JobKind>;
/** blocked_content と crisis は、T-095 より前の記録を読むためだけに残す。新しくは作らない。 */
export const ErrorCode = z.enum([
  "stopped",
  "daily_limit",
  "blocked_content",
  "crisis",
  "not_enough_energy",
  "provider_failed",
  "provider_unknown",
  "cost_exceeded",
  "expired",
  "busy",
  "invalid",
]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export class GenerationError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.name = "GenerationError";
    this.code = code;
  }
}

export const Quote = z.object({
  estimateMicroUsd: MicroUsd,
  reserveMilliEnergy: MilliEnergy.nonnegative(),
  userCapMicroUsd: MicroUsd,
  globalCapMicroUsd: MicroUsd,
  milliYenPerUsd: z.number().int().positive(),
  markupPermille: z.number().int().positive(),
});
export type Quote = z.infer<typeof Quote>;

export const Outcome = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    artifact: z.object({
      key: z.uuid(),
      url: z.string().min(1),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      mime: z.string(),
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      seconds: z.number().positive().optional(),
    }),
  }),
  z.object({ ok: z.literal(false), code: ErrorCode }),
]);
export type Outcome = z.infer<typeof Outcome>;

// checked と approved は、T-095 より前の検査の進み。古い記録を読むためだけに残す。
const Progress = z.object({
  checked: z.number().int().nonnegative().default(0),
  pending: z.boolean().default(false),
  reservationId: z.uuid().optional(),
  output: z.string().optional(),
  approved: z.boolean().default(false),
  outcome: Outcome.optional(),
});
export type Progress = z.infer<typeof Progress>;

export const JobRow = z.object({
  id: z.uuid(),
  userId: UserId,
  idempotencyKey: z.string(),
  requestHash: z.string(),
  kind: JobKind,
  request: z.string(),
  quote: Quote,
  costMicroUsd: MicroUsd,
  artifactKey: z.uuid(),
  status: z.enum(["queued", "running", "done", "failed"]),
  progress: Progress,
  result: Outcome.nullable(),
  deadline: IsoTime,
  attempts: z.number().int().nonnegative(),
  leaseToken: z.uuid().nullable(),
  leaseUntil: IsoTime.nullable(),
});
export type JobRow = z.infer<typeof JobRow>;
export type ClaimedJob = JobRow & { leaseToken: string; leaseUntil: string };
