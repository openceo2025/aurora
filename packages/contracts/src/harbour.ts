// 汐灯港の作品。依頼（企画）から社員が文章を作り、利用者が直して街に出す。
// 作ったものは、そのものの名前で呼ぶ（2026-12-07のオーナー決定。本に見立てない）。
// サーバーにつながるのは、いまは最初の会社（汐風制作室）の依頼・文章・編集・街に出すことだけ（T-081、T-088）。
// 会社の設立、道具、資料棚、社員の設定、コインの取り込みは、まだ画面の端末の記録にある。
import { z } from "zod";
import { IsoTime } from "./common.ts";

/** 作品の番号。画面が発行する UUID。同じ番号の再送は、同じ作品として扱う。 */
export const HarbourWorkId = z.uuid().brand<"HarbourWorkId">();
export type HarbourWorkId = z.infer<typeof HarbourWorkId>;

/** 会社の区画。studio は最初の制作室、ほかは空地に建てた会社。 */
export const HarbourCompanyId = z.enum(["studio", "west", "quay", "hill"]);
export type HarbourCompanyId = z.infer<typeof HarbourCompanyId>;

/** 作品の種類。いまは文章だけ。絵やアプリは、部屋の物と一緒に足す。 */
export const HarbourKind = z.enum(["text"]);
export type HarbourKind = z.infer<typeof HarbourKind>;

/**
 * - drafting：社員が文章を作っている。
 * - drafted：文章ができた。直して街に出せる。
 * - released：街に出した。
 * - failed：文章を作れなかった。
 */
export const HarbourWorkState = z.enum(["drafting", "drafted", "released", "failed"]);
export type HarbourWorkState = z.infer<typeof HarbourWorkState>;

// 字数は港の画面（apps/web/src/features/world/game.ts）と同じ。
export const HarbourBrief = z.string().trim().min(1).max(1600);
export const HarbourTitle = z.string().trim().min(1).max(42);
export const HarbourBody = z.string().trim().min(1).max(1600);

export const HarbourWorkView = z.object({
  id: HarbourWorkId,
  companyId: HarbourCompanyId,
  kind: HarbourKind,
  /** 依頼の言葉。 */
  brief: z.string(),
  state: HarbourWorkState,
  /** 文章ができるまでは空。 */
  title: z.string(),
  body: z.string(),
  requestedAt: IsoTime,
  draftedAt: IsoTime.optional(),
  releasedAt: IsoTime.optional(),
});
export type HarbourWorkView = z.infer<typeof HarbourWorkView>;

/** 本人の作品だけ。新しい順。 */
export const HarbourView = z.object({ works: z.array(HarbourWorkView).max(50) });
export type HarbourView = z.infer<typeof HarbourView>;
