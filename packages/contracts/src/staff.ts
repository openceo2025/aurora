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

// ── 社員と話す（T-099） ──

/** 作業中の利用者のひとこと（口を挟む）。社員の次の呼び出しで渡す。 */
export const StaffSay = z.string().trim().min(1).max(1000);

/** 社員の質問への答え。選択肢の1つか、利用者が書いた答え。 */
export const StaffAnswer = z.string().trim().min(1).max(200);

/** 答えの出どころ。owner：利用者が選んだ・書いた。omakase：「おまかせ」。timeout：期限までに答えがなかった。 */
export const StaffAnswerBy = z.enum(["owner", "omakase", "timeout"]);
export type StaffAnswerBy = z.infer<typeof StaffAnswerBy>;

// ── 作ったものを動かして確かめる（T-103） ──

/** 1回の頼みで、動かして確かめられる回数。 */
export const staffTrialLimit = 3;

/**
 * 作品のコードが出したエラー。文は作品の中のコードが作るので、参考の資料として扱う。
 * line は、社員のファイルの中の行（分かるときだけ）。
 */
export const StaffPageError = z.object({
  message: z.string().trim().min(1).max(300),
  line: z.number().int().positive().max(1_000_000).optional(),
});
export type StaffPageError = z.infer<typeof StaffPageError>;

/** 画面に出ている文字と、ボタンの名前。どちらも作品の中のコードが作る。 */
export const StaffScreen = z.object({
  text: z.string().max(600),
  buttons: z.array(z.string().max(40)).max(12),
});
export type StaffScreen = z.infer<typeof StaffScreen>;

/** 途中の様子の数の上限（T-122）。 */
export const staffMomentLimit = 8;

/**
 * 触りながら見た、途中の様子の1つ（T-122）。at は開いてからの秒、did はそのときにしたこと、
 * changed は前の様子から画面（文字・要素の位置・キャンバスの絵）が変わったか、text はそのときの画面の文字。
 * did 以外は作品の中のコードが作れるので、参考の資料として扱う。
 */
export const StaffMoment = z.object({
  at: z.number().min(0).max(60),
  did: z.string().max(40),
  changed: z.boolean(),
  text: z.string().max(200),
});
export type StaffMoment = z.infer<typeof StaffMoment>;

/**
 * 開いてすぐの画面、押したもの、押して数秒見たあとの画面。moments は、押したあと触りながら見た途中の様子
 * （T-122。古い画面は送らない）。
 */
const screens = {
  opened: StaffScreen,
  pressed: z.string().max(40).optional(),
  after: StaffScreen,
  moments: z.array(StaffMoment).max(staffMomentLimit).optional(),
};

/** 動かした結果。screens がなければ、動き始めたあと、画面の様子が返ってこなかった（重い処理で止まったなど）。 */
export const StaffTrialReport = z.strictObject({
  errors: z.array(StaffPageError).max(5),
  screens: z.object(screens).optional(),
});
export type StaffTrialReport = z.infer<typeof StaffTrialReport>;

/** 頼みの中の出来事。話す画面のやりとりは、これを起きた順に並べる。 */
export const StaffLogEntry = z.discriminatedUnion("kind", [
  /** 社員の考えていること（道具に添えた一言と、報告にならなかった返事）。200字まで。 */
  z.object({ kind: z.literal("thought"), text: z.string().max(200), at: IsoTime }),
  /** 机の道具を使った。ファイルの中身は入れない。 */
  z.object({
    kind: z.literal("tool"),
    tool: StaffTool,
    path: z.string().optional(),
    ok: z.boolean(),
    at: IsoTime,
  }),
  /** 利用者が口を挟んだ。heard：社員の呼び出しに渡した。 */
  z.object({ kind: z.literal("said"), text: z.string(), heard: z.boolean(), at: IsoTime }),
  /** 社員の質問（1作品に1回まで）。 */
  z.object({
    kind: z.literal("question"),
    text: z.string(),
    choices: z.array(z.string()).min(2).max(4),
    /** おすすめ。choices の1つ。「おまかせ」と期限切れのとき、これになる。 */
    recommended: z.string(),
    /** この時刻までに答えがなければ、社員はおすすめで進む。 */
    expiresAt: IsoTime,
    answer: z.object({ text: z.string(), by: StaffAnswerBy, at: IsoTime }).optional(),
    at: IsoTime,
  }),
  /**
   * 作ったものを動かして確かめる（T-103）。動かすのは、利用者が開いている画面の中の、隔離した枠。
   * running：画面が動かすのを待っている。tried：動かした（errors は出たエラーの数）。unseen：結果が来なかったか、様子を返さずに止まった。
   */
  z.object({
    kind: z.literal("trial"),
    /** この頼みで何回目か。結果を返す命令（staff.tried）に付ける。 */
    trial: z.number().int().min(1).max(staffTrialLimit),
    path: z.string(),
    version: z.number().int().positive(),
    state: z.enum(["running", "tried", "unseen"]),
    errors: z.number().int().nonnegative(),
    at: IsoTime,
  }),
]);
export type StaffLogEntry = z.infer<typeof StaffLogEntry>;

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
  /** 使った道具の流れ（机の道具だけ）。街の動き（T-100）で使う。 */
  steps: z.array(StaffStep),
  /** 頼みの中の出来事（考えていること・道具・口を挟んだ言葉・質問）。起きた順。T-099 より前の出来事には入らない。 */
  log: z.array(StaffLogEntry).default([]),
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

// ── できたものを開く（T-101） ──

/** ファイルの種類。page：動かせるもの（ゲーム、アプリ、ページ）。document：読む文書。other：そのほか。 */
export type StaffFileKind = "page" | "document" | "other";

/** ファイルの名前の終わりから、種類を決める。 */
export function staffFileKind(path: string): StaffFileKind {
  if (/\.html?$/iu.test(path)) return "page";
  return /\.(?:md|markdown|txt)$/iu.test(path) ? "document" : "other";
}

/**
 * 社員が作ったページを動かす枠の許し（iframe の sandbox と、配る応答の Content-Security-Policy の sandbox で同じもの）。
 * allow-same-origin は入れない（枠の中のコードを、本体のログイン・データ・画面から切り離す）。
 * allow-forms は入力欄を送る動き（中の JavaScript が受ける）、allow-modals は alert・confirm のため。外へは送れない。
 */
export const staffPageSandbox = "allow-scripts allow-forms allow-modals";

// ── アプリに書いたことを残す（T-119） ──

/** 1作品で残せる字数（鍵と値の合計。ブラウザの localStorage と同じく、UTF-16 の数で数える）。 */
export const staffKeptLimit = 200_000;

/**
 * 作品のコードが localStorage に入れたもの。鍵と値の組を、入れた順に並べる。
 * 鍵には何でも入る（__proto__ など）ので、オブジェクトにしない。中身は、ただの文字として扱う。
 */
export const StaffKept = z
  .array(z.tuple([z.string(), z.string()]))
  .refine((entries) => entries.reduce((sum, [key, value]) => sum + key.length + value.length, 0) <= staffKeptLimit)
  .refine((entries) => new Set(entries.map(([key]) => key)).size === entries.length);
export type StaffKept = z.infer<typeof StaffKept>;

/**
 * 書いたことを残す要求（PUT /api/staff/works/:work/kept）。いつも全部を送り、後から届いたものが残る。
 * 同じ画面（opening）からは、順番（seq）の新しいものだけを受ける（再送と、追い越しで、古い中身に戻さない）。
 */
export const StaffKeptSave = z.object({
  opening: z.uuid(),
  seq: z.number().int().positive().max(2_000_000_000),
  entries: StaffKept,
});
export type StaffKeptSave = z.infer<typeof StaffKeptSave>;

/**
 * 枠の中のページから、本体の画面へ渡すもの（postMessage）。種類（kind）を足して広げる。
 * AIが書いたコードも同じ形を送れるので、本体は、いま開いている枠から来たものだけを受け、この形で確かめる。
 * - kept：localStorage の中身が変わった。いまの全部。
 * - error：作品のコードがエラーを出した（T-103）。
 * - running：試しの枠が動き始めた。tried：試しの枠で、押して見た画面の様子（T-103）。
 */
export const StaffPageMessage = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("kept"), entries: StaffKept }),
  z.object({ kind: z.literal("error"), error: StaffPageError }),
  z.object({ kind: z.literal("running") }),
  z.object({ kind: z.literal("tried"), ...screens }),
]);
export type StaffPageMessage = z.infer<typeof StaffPageMessage>;
