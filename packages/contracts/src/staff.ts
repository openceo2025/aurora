// 社員（AIエージェント）の仕事（T-096）。
// 利用者が頼むと、社員がモデルで道具を選び、サーバーが確かめて実行する。これを、社員が報告するまで繰り返す。
// 作業場は（利用者、会社、作品）ごと。作品はファイルの集まりで、ファイルの版はサーバーが追記で持つ。
// 旧入口の agent（つくり手・秘書）とは別のもの。
import { z } from "zod";
import { IsoTime } from "./common.ts";
import { HarbourCompanyId } from "./harbour.ts";

/** 作品（作業場）の番号。画面が発行する UUID。 */
export const StaffWorkId = z.uuid().brand<"StaffWorkId">();
export type StaffWorkId = z.infer<typeof StaffWorkId>;

/** 頼みの番号。画面が発行する UUID。同じ番号・同じ内容の再送は、1回として扱う。 */
export const StaffRunId = z.uuid().brand<"StaffRunId">();
export type StaffRunId = z.infer<typeof StaffRunId>;

/** 利用者の頼み。 */
export const StaffAsk = z.string().trim().min(1).max(2000);

/** 机の道具。メモと予定、パソコンほかの家具の道具は、あとの票で足す。 */
export const StaffTool = z.enum(["list_files", "read_file", "write_file", "edit_file"]);
export type StaffTool = z.infer<typeof StaffTool>;

/**
 * - working：社員が進めている。
 * - done：社員が報告して終わった。
 * - stopped：利用者が止めた（user）か、手数・原価の上限で止めた（limit）。それまでのファイルは残る。
 * - failed：呼び出しが失敗して、続けられなかった。
 */
export const StaffRunState = z.enum(["working", "done", "stopped", "failed"]);
export type StaffRunState = z.infer<typeof StaffRunState>;

export const StaffStopReason = z.enum(["user", "limit"]);
export type StaffStopReason = z.infer<typeof StaffStopReason>;

/** 社員が使った道具の1回。画面の動き（机に向かう）は、これから作る。ファイルの中身は入れない。 */
export const StaffStep = z.object({
  tool: StaffTool,
  /** 触ったファイル。一覧のときは入らない。 */
  path: z.string().optional(),
  /** 道具が失敗を返したときは false（ないファイル、直す文が見つからない、パスの決まり違反など）。 */
  ok: z.boolean(),
  at: IsoTime,
});
export type StaffStep = z.infer<typeof StaffStep>;

export const StaffRunView = z.object({
  id: StaffRunId,
  companyId: HarbourCompanyId,
  workId: StaffWorkId,
  state: StaffRunState,
  ask: z.string(),
  /** 社員の報告。終わるまでは空。 */
  reply: z.string(),
  stopReason: StaffStopReason.optional(),
  /** failed のときの理由の符号（provider_failed、daily_limit など）。 */
  failure: z.string().max(40).optional(),
  steps: z.array(StaffStep),
  startedAt: IsoTime,
  updatedAt: IsoTime,
});
export type StaffRunView = z.infer<typeof StaffRunView>;

/** ファイルの最新の版。中身は写しに入れない。 */
export const StaffFileView = z.object({
  workId: StaffWorkId,
  path: z.string(),
  version: z.number().int().positive(),
  chars: z.number().int().nonnegative(),
  updatedAt: IsoTime,
});
export type StaffFileView = z.infer<typeof StaffFileView>;

export const StaffWorkView = z.object({
  id: StaffWorkId,
  companyId: HarbourCompanyId,
  /** 最初の頼みの1行目（40字まで）。 */
  title: z.string(),
  files: z.array(StaffFileView),
  /** 街に出した時刻（T-098）。出していなければ入らない。 */
  releasedAt: IsoTime.optional(),
  createdAt: IsoTime,
  updatedAt: IsoTime,
});
export type StaffWorkView = z.infer<typeof StaffWorkView>;

/** 写しの staff。本人の作品と頼み（どちらも新しい順に20まで）。 */
export const StaffView = z.object({
  works: z.array(StaffWorkView),
  runs: z.array(StaffRunView),
});
export type StaffView = z.infer<typeof StaffView>;
