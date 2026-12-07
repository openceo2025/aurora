// 汐灯港の作品。依頼（企画）から社員が文章を作り、利用者が直して街に出す。
// 作ったものは、そのものの名前で呼ぶ（2026-12-07のオーナー決定。本に見立てない）。
// サーバーにつながるのは、いまは最初の会社（汐風制作室）の依頼・文章・編集・街に出すこと（T-081、T-088）と、
// 社員との相談（T-091）だけ。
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

// ── 社員との相談（T-091） ──
// 話すうちに、社員が質問（1回まで）・企画・要る物を示す。企画を受けると、作品（文章）の依頼になる。

/** 相談の番号。画面が発行する UUID。 */
export const HarbourConsultId = z.uuid().brand<"HarbourConsultId">();
export type HarbourConsultId = z.infer<typeof HarbourConsultId>;

/** 相談で利用者が話した1回の番号。画面が発行する UUID。同じ番号・同じ内容の再送は、1回として扱う。 */
export const HarbourTurnId = z.uuid().brand<"HarbourTurnId">();
export type HarbourTurnId = z.infer<typeof HarbourTurnId>;

/** 利用者の発言。 */
export const HarbourSay = z.string().trim().min(1).max(600);

/**
 * 部屋の物（最初からある机のほか）。docs/harbour-service-plan.md の「部屋の物と順番」。
 * いまはどれも港にない。社員が、頼まれたものに要る物を勧めるときに使う。
 */
export const HarbourObject = z.enum([
  "easel", // 絵描き台：絵
  "computer", // パソコン：アプリ・遊べるページ
  "portal", // ポータル：本物のURLで見せる
  "archive", // 資料棚：ファイルの持ち込みと保管
  "gramophone", // 蓄音機とマイク：歌・BGM・声
  "camera", // ビデオカメラ：動画
  "sandbox", // 作業用サーバー：隔離した環境でコードを書いて動かす
  "github", // GitHub：コードを本人のリポジトリに置く
  "accounts", // 外のアカウント：本人の代わりに送る
]);
export type HarbourObject = z.infer<typeof HarbourObject>;

/** 社員の質問。画面は選択肢のあとに「おまかせ」を必ず出す。答えは harbour.talk で送る。 */
export const HarbourQuestion = z.object({
  text: z.string(),
  options: z.array(z.string()).min(2).max(4),
  /** 選択肢の1つ。 */
  recommended: z.string(),
});
export type HarbourQuestion = z.infer<typeof HarbourQuestion>;

/** 社員の企画。受けると、作品（文章）の依頼になる。 */
export const HarbourPlan = z.object({ title: z.string(), brief: z.string() });
export type HarbourPlan = z.infer<typeof HarbourPlan>;

/** 利用者の発言と、社員の返事。審査を通ったものだけ。 */
export const HarbourExchange = z.object({
  id: HarbourTurnId,
  say: z.string(),
  reply: z.string(),
  question: HarbourQuestion.optional(),
  plan: HarbourPlan.optional(),
  /** 社員が勧めた物。 */
  suggest: HarbourObject.optional(),
  saidAt: IsoTime,
  repliedAt: IsoTime,
});
export type HarbourExchange = z.infer<typeof HarbourExchange>;

/**
 * - open：話せる。
 * - waiting：社員が返事を考えている。
 * - commissioned：企画を受けて、作品を頼んだ。
 * - crisis：危機の定型文を出して、この相談を止めた。
 */
export const HarbourConsultState = z.enum(["open", "waiting", "commissioned", "crisis"]);
export type HarbourConsultState = z.infer<typeof HarbourConsultState>;

export const HarbourConsultView = z.object({
  id: HarbourConsultId,
  companyId: HarbourCompanyId,
  state: HarbourConsultState,
  /** 返事まで済んだやりとり。古い順。返事を待つ発言と、止めた発言は入れない。 */
  exchanges: z.array(HarbourExchange).max(10),
  /** 直前の発言に返事ができなかった理由。blocked は審査で止めた、failed は返事を作れなかった。 */
  notice: z.enum(["blocked", "failed"]).optional(),
  /** 危機の定型文（content/safety/crisis.md）。state が crisis のときだけ。 */
  crisisText: z.string().optional(),
  /** 企画で頼んだ作品。 */
  workId: HarbourWorkId.optional(),
  startedAt: IsoTime,
  updatedAt: IsoTime,
});
export type HarbourConsultView = z.infer<typeof HarbourConsultView>;

/** 本人の作品と相談だけ。どちらも新しい順。 */
export const HarbourView = z.object({
  works: z.array(HarbourWorkView).max(50),
  consults: z.array(HarbourConsultView).max(20),
});
export type HarbourView = z.infer<typeof HarbourView>;
