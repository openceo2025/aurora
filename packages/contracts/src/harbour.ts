// 汐灯港。ログインした利用者の航海記録（名前と進み、会社と社員、家具。T-098）と、
// 港の作品（依頼から社員が文章を作る。T-081、T-088）、社員との相談（T-091）。
// 作ったものは、そのものの名前で呼ぶ（2026-12-07のオーナー決定。本に見立てない）。
// 港の画面で作りたいものを書くと、社員（staff.ts、T-096）に頼む。港の作品と相談は、新しい画面では使わない。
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

/** 利用者の発言と、社員の返事。返事まで済んだものだけ。 */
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
 * - crisis：T-095 より前に、危機の判定で止めた相談。古い記録を読むためだけに残す。新しくは作らない。
 */
export const HarbourConsultState = z.enum(["open", "waiting", "commissioned", "crisis"]);
export type HarbourConsultState = z.infer<typeof HarbourConsultState>;

export const HarbourConsultView = z.object({
  id: HarbourConsultId,
  companyId: HarbourCompanyId,
  state: HarbourConsultState,
  /** 返事まで済んだやりとり。古い順。返事を待つ発言と、止めた発言は入れない。 */
  exchanges: z.array(HarbourExchange).max(10),
  /**
   * 直前の発言に返事ができなかった理由。failed は返事を作れなかった。
   * blocked は T-095 より前に審査で止めた（古い記録だけ。新しくは付けない）。
   */
  notice: z.enum(["blocked", "failed"]).optional(),
  /** 企画で頼んだ作品。 */
  workId: HarbourWorkId.optional(),
  startedAt: IsoTime,
  updatedAt: IsoTime,
});
export type HarbourConsultView = z.infer<typeof HarbourConsultView>;

// ── 航海記録（T-098） ──
// 利用者ごとに1つ。コインはサーバーの台帳（写しの wallet）。決まりの数は、端末の港（画面の game.ts）と同じものを使う。

/** 相棒になれる5人。社員の顔でもある。 */
export const HarbourFace = z.enum(["mio", "kai", "ritsu", "nagi", "ren"]);
export type HarbourFace = z.infer<typeof HarbourFace>;

export const HarbourTone = z.enum(["穏やか", "気さく", "端的"]);
export type HarbourTone = z.infer<typeof HarbourTone>;

export const harbourCast: Record<HarbourFace, { name: string; role: string; tone: HarbourTone }> = {
  kai: { name: "カイ", role: "企画・文章", tone: "気さく" },
  mio: { name: "澪", role: "企画・デザイン", tone: "穏やか" },
  ritsu: { name: "航", role: "調べもの・編集", tone: "気さく" },
  nagi: { name: "凪", role: "絵と彩色", tone: "端的" },
  ren: { name: "蓮", role: "設計・制作", tone: "穏やか" },
};

/**
 * 航海記録の進み。arrival：島に着いた。partners：相棒を選んでいる。founding：社名を決めている。harbour：会社を開いた。
 */
export const HarbourPhase = z.enum(["arrival", "partners", "founding", "harbour"]);
export type HarbourPhase = z.infer<typeof HarbourPhase>;

/** 会社を建てられる空地。 */
export const HarbourPlotId = z.enum(["west", "quay", "hill"]);
export type HarbourPlotId = z.infer<typeof HarbourPlotId>;

/** 空地の値段（コイン）と、使えるようになる「街に出した作品」の数、最初の社員の顔。 */
export const harbourPlots: Record<HarbourPlotId, { cost: number; released: number; face: HarbourFace }> = {
  west: { cost: 120, released: 1, face: "ritsu" },
  quay: { cost: 180, released: 2, face: "nagi" },
  hill: { cost: 240, released: 3, face: "ren" },
};

/** 置いた家具。机は最初からあるので入れない。 */
export const HarbourFurnitureId = z.enum(["archive", "telescope"]);
export type HarbourFurnitureId = z.infer<typeof HarbourFurnitureId>;

/** 家具の値段（コイン）と、置けるようになる「街に出した作品」と会社の数。 */
export const harbourFurniture: Record<
  HarbourFurnitureId,
  { cost: number; released: number; companies: number; label: string }
> = {
  telescope: { cost: 30, released: 1, companies: 1, label: "調査用の望遠鏡" },
  archive: { cost: 40, released: 1, companies: 2, label: "継続案件の資料棚" },
};

/** 開業支度金と、作品を街に出したお祝い（コイン）。 */
export const harbourWelcomeCoins = 100;
export const harbourReleaseCoins = 120;

export const HarbourPlayer = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[^\p{C}\r\n]+$/u);
/** 会社の名前と社員の名前。 */
export const HarbourName = z.string().trim().min(1).max(42);
export const HarbourPreference = z.string().trim().max(180);
export const HarbourGreeting = z.string().trim().max(150);
export const HarbourPortrait = z
  .string()
  .max(650_000)
  .regex(/^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/);

export const HarbourCompanyView = z.object({
  id: HarbourCompanyId,
  name: z.string(),
  /** 社員の名前。 */
  agent: z.string(),
  face: HarbourFace,
  tone: HarbourTone,
  /** 利用者が社員に伝えた、こだわり。 */
  preference: z.string(),
  greeting: z.string().optional(),
  /** 立ち絵の版。なければ入らない。絵は GET /api/harbour/portraits/:company で読む。 */
  portrait: z.number().int().positive().optional(),
});
export type HarbourCompanyView = z.infer<typeof HarbourCompanyView>;

export const HarbourRecordView = z.object({
  player: z.string(),
  phase: HarbourPhase,
  /** founding のときの相棒。 */
  partner: HarbourFace.optional(),
  /** 会社を開いた直後の、歓迎のあいさつを出すか。 */
  welcome: z.boolean(),
  /** new：サーバーで始めた。device：端末の記録を取り込んだ。 */
  source: z.enum(["new", "device"]),
  companies: z.array(HarbourCompanyView).max(4),
  furniture: z.array(HarbourFurnitureId),
  /** 街に出した作品の数。 */
  released: z.number().int().nonnegative(),
  updatedAt: IsoTime,
});
export type HarbourRecordView = z.infer<typeof HarbourRecordView>;

/** 取り込む作品。社員の作品になり、本文は「本文.md」、資料は「メモ.md」になる。 */
export const HarbourImportWork = z.object({
  companyId: HarbourCompanyId,
  title: HarbourTitle,
  body: HarbourBody,
  notes: z.string().trim().max(1600),
  released: z.boolean(),
  /** 前の版。古い順。 */
  versions: z.array(z.object({ title: HarbourTitle, body: HarbourBody })).max(20),
});
export type HarbourImportWork = z.infer<typeof HarbourImportWork>;

/** 端末の記録から取り込むもの。立ち絵は、取り込みのあとに harbour.customize で送る。 */
export const HarbourImport = z
  .object({
    player: HarbourPlayer,
    phase: HarbourPhase,
    partner: HarbourFace.optional(),
    welcome: z.boolean(),
    companies: z
      .array(
        z.object({
          id: HarbourCompanyId,
          name: HarbourName,
          agent: HarbourName,
          face: HarbourFace,
          tone: HarbourTone,
          preference: HarbourPreference,
          greeting: HarbourGreeting.optional(),
        }),
      )
      .max(4),
    furniture: z.array(HarbourFurnitureId).max(2),
    /** 端末の記録の残高。 */
    coins: z.number().int().min(0).max(1_000_000),
    works: z.array(HarbourImportWork).max(100),
  })
  .superRefine((record, context) => {
    const issue = (message: string) => context.addIssue({ code: "custom", message });
    const companies = record.companies.map(({ id }) => id);
    if (new Set(companies).size !== companies.length) issue("会社が重なっています。");
    if (new Set(record.furniture).size !== record.furniture.length) issue("家具が重なっています。");
    if (record.phase === "founding" && !record.partner) issue("相棒がありません。");
    if (record.phase === "harbour") {
      if (!companies.includes("studio")) issue("最初の会社がありません。");
      if (record.works.some(({ companyId }) => !companies.includes(companyId))) issue("作品の会社がありません。");
    } else if (companies.length || record.furniture.length || record.works.length || record.coins) {
      issue("会社を開く前の記録に、会社・家具・作品・コインは入りません。");
    }
  });
export type HarbourImport = z.infer<typeof HarbourImport>;

/** 本人の作品と相談だけ。どちらも新しい順。 */
export const HarbourView = z.object({
  works: z.array(HarbourWorkView).max(50),
  consults: z.array(HarbourConsultView).max(20),
  /** 航海記録（T-098）。記録の仕組みをつないだ環境でだけ入る。まだなければ null。 */
  record: HarbourRecordView.nullable().optional(),
});
export type HarbourView = z.infer<typeof HarbourView>;
