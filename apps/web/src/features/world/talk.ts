import type { StaffLogEntry, StaffRunView } from "@aurora/contracts";

// 社員と話す画面（T-099）の、やりとりの言葉。画面（Talk.tsx）は、ここで作った文を並べるだけにする。

export type ToolEntry = Extract<StaffLogEntry, { kind: "tool" }>;
export type SaidEntry = Extract<StaffLogEntry, { kind: "said" }>;
export type TrialEntry = Extract<StaffLogEntry, { kind: "trial" }>;
export type QuestionEntry = Extract<StaffLogEntry, { kind: "question" }>;

/**
 * 社員の文を、画面で読む文にする。Markdown の強調の印（** と __）と見出しの # を外し、
 * 箇条書きの印（-・*・+）は「・」にする。改行は保つ。
 */
export function plain(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s{0,3}#{1,6}\s+/, "")
        .replace(/^(\s*)[-*+]\s+/, "$1・")
        .replace(/\*\*|__/g, ""),
    )
    .join("\n")
    .trim();
}

/** 頼みごとの例（入力欄の例は1つ目、「たたき台をおまかせ」は順に）。遊ぶもの、使うもの、日々の用事を混ぜる。 */
export const ideas = [
  "指で遊べる小さなゲームを作って",
  "割り勘をすぐ計算できるアプリを作って",
  "一泊二日の旅の持ち物リストを作って",
  "友だちの誕生日に見せる、おめでとうのページを作って",
  "片手で遊べる、反射神経を試すゲームを作って",
  "来週の献立と買い物リストを考えて",
] as const;

/** 使った道具の一文。 */
export function toolLine({ tool, path, ok }: ToolEntry) {
  const name = path ? "「" + path + "」" : "ファイル";
  switch (tool) {
    case "list_files":
      return ok ? "ファイルの一覧を見た" : "ファイルの一覧を見られなかった";
    case "read_file":
      return name + (ok ? "を読んだ" : "を読めなかった");
    case "write_file":
      return name + (ok ? "を書いた" : "を書けなかった");
    case "edit_file":
      return name + (ok ? "を直した" : "を直せなかった");
  }
}

/** 画面が動かすのを待っている回（T-103）。進めている頼みだけ。 */
export function runningTrial(run: StaffRunView | undefined): TrialEntry | undefined {
  if (run?.state !== "working") return undefined;
  return run.log.findLast((entry): entry is TrialEntry => entry.kind === "trial" && entry.state === "running");
}

/** 作ったものを動かして確かめた一文（T-103）。 */
export function trialLine({ path, state, errors }: TrialEntry, run: Pick<StaffRunView, "state">) {
  const name = "「" + path + "」";
  switch (state) {
    case "running":
      return run.state === "working" ? name + "を動かしている" : name + "を動かす前に終わった";
    case "unseen":
      return name + "を動かして確かめられなかった";
    case "tried":
      return name + (errors > 0 ? "を動かすと、エラーが" + errors + "つ出た" : "を動かした。エラーは出なかった");
  }
}

/** 口を挟んだ言葉が、社員に届いたか。 */
export function heardLine(entry: SaidEntry, run: Pick<StaffRunView, "state">) {
  if (entry.heard) return "届きました";
  return run.state === "working" ? "次の手で伝えます" : "届く前に終わりました";
}

/** 答えを待っている質問。進めている頼みで、まだ答えのない質問だけ。 */
export function waitingQuestion(run: StaffRunView | undefined): QuestionEntry | undefined {
  if (run?.state !== "working") return undefined;
  return run.log.find((entry): entry is QuestionEntry => entry.kind === "question" && !entry.answer);
}

/** 質問への答えの一文。答えていなければ、頼みの様子から。 */
export function answerLine(question: QuestionEntry, run: Pick<StaffRunView, "state">) {
  const { answer } = question;
  if (!answer) return run.state === "working" ? "" : "答えないまま終わりました";
  switch (answer.by) {
    case "owner":
      return question.choices.includes(answer.text)
        ? "「" + answer.text + "」を選びました"
        : "「" + answer.text + "」と答えました";
    case "omakase":
      return "おまかせしました（おすすめの「" + answer.text + "」）";
    case "timeout":
      return "答えがなかったので、おすすめの「" + answer.text + "」で進みました";
  }
}

const clock = new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tokyo" });

/** 答えがなければ、おすすめで進む時刻（日本時間）。 */
export function expiresLine(question: QuestionEntry) {
  return "答えがなければ、" + clock.format(new Date(question.expiresAt)) + "におすすめで進めます";
}

/** 終わり方の一文（社員の言葉）。報告で終わったとき・進めている間は undefined。失敗の符号は見せない。 */
export function endingLine(run: StaffRunView) {
  if (run.state === "stopped") {
    return run.stopReason === "limit"
      ? "決められた手数を使い切ったので、ここで止めました。続きは、また頼んでください。"
      : "ここで手を止めました。続きは、また頼んでください。";
  }
  if (run.state !== "failed") return undefined;
  switch (run.failure) {
    case "daily_limit":
      return "今日の分はここまでです。明日また頼んでください。";
    case "spend_cap":
      return "決めてある利用の上限に届いたので、手を止めました。";
    case "not_enough_energy":
      return "エネルギーが足りないので、手を止めました。";
    default:
      return "途中でうまく進められませんでした。もう一度頼んでください。";
  }
}

/** 社員のいまの様子。 */
export function stateLine(run: StaffRunView | undefined) {
  if (!run) return "頼みを待っています";
  if (waitingQuestion(run)) return "質問の答えを待っています";
  if (runningTrial(run)) return "動かして確かめています";
  switch (run.state) {
    case "working":
      return "作業しています";
    case "done":
      return "報告しました";
    case "stopped":
      return "手を止めました";
    case "failed":
      return "途中で止まりました";
  }
}

/** 社員の、相談を始めるひとこと。社員の設定にひとことがなければ、口調から。 */
export function greeting(company: { greeting?: string; tone: string }) {
  if (company.greeting) return company.greeting;
  if (company.tone === "気さく") return "今日は何を作ろうか。思いついたことから聞かせて。";
  if (company.tone === "端的") return "何を作る？ まず、案を聞かせて。";
  return "今日は何を作りましょうか。まだ名前のないアイデアでも、聞かせてください。";
}
