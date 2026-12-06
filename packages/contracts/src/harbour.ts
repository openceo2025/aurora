// 汐灯港の本。依頼（企画）から原稿を作り、書店に並べる（刊行）。
// サーバーにつながるのは、いまは最初の会社（汐風制作室）の依頼・原稿・編集・刊行だけ（T-081）。
// 会社の設立、道具、資料棚、社員の設定、コインの取り込みは、まだ画面の端末の記録にある。
import { z } from "zod";
import { IsoTime } from "./common.ts";

/** 本の番号。画面が発行する UUID。同じ番号の再送は、同じ本として扱う。 */
export const HarbourBookId = z.uuid().brand<"HarbourBookId">();
export type HarbourBookId = z.infer<typeof HarbourBookId>;

/** 会社の区画。studio は最初の制作室、ほかは空地に建てた会社。 */
export const HarbourCompanyId = z.enum(["studio", "west", "quay", "hill"]);
export type HarbourCompanyId = z.infer<typeof HarbourCompanyId>;

export const HarbourFormat = z.enum(["小冊子", "謎解き", "絵札"]);
export type HarbourFormat = z.infer<typeof HarbourFormat>;

/**
 * - drafting：原稿を作っている。
 * - drafted：原稿ができた。編集して刊行できる。
 * - shelved：書店に並んだ。
 * - failed：原稿を作れなかった。
 */
export const HarbourBookState = z.enum(["drafting", "drafted", "shelved", "failed"]);
export type HarbourBookState = z.infer<typeof HarbourBookState>;

// 字数は港の画面（apps/web/src/features/world/game.ts）と同じ。
export const HarbourBrief = z.string().trim().min(1).max(1600);
export const HarbourTitle = z.string().trim().min(1).max(42);
export const HarbourBody = z.string().trim().min(1).max(1600);
export const HarbourAnswer = z.string().trim().max(80);

export const HarbourBookView = z.object({
  id: HarbourBookId,
  companyId: HarbourCompanyId,
  format: HarbourFormat,
  /** 依頼の言葉。 */
  brief: z.string(),
  state: HarbourBookState,
  /** 原稿ができるまでは空。 */
  title: z.string(),
  body: z.string(),
  /** 謎解きの答え。ほかの形式は空。 */
  answer: z.string(),
  requestedAt: IsoTime,
  draftedAt: IsoTime.optional(),
  shelvedAt: IsoTime.optional(),
});
export type HarbourBookView = z.infer<typeof HarbourBookView>;

/** 本人の本だけ。新しい順。 */
export const HarbourView = z.object({ books: z.array(HarbourBookView).max(50) });
export type HarbourView = z.infer<typeof HarbourView>;
