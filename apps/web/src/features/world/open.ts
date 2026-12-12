import { staffFileKind, type StaffFileView, type StaffPageError, type StaffRunView } from "@aurora/contracts";

// できたものを開く画面（T-101）の決まり。何を先に開くか、何と呼ぶか、どこから読むか。

/** 作品のページを配る場所（オリジン）。空なら、本体と同じ場所。作品用の場所に移すときは、ここだけを替える。 */
const pagesOrigin = "";

const address = (file: Pick<StaffFileView, "path" | "version"> & { workId: string }, kind: "file" | "page") =>
  `/api/staff/works/${file.workId}/${kind}?${new URLSearchParams({ path: file.path, v: String(file.version) })}`;

/** ページを、隔離して動かす場所。 */
export const pageUrl = (file: StaffFileView) => pagesOrigin + address(file, "page");
/** ページを、社員の代わりに動かして確かめる場所（T-103）。 */
export const trialUrl = (file: Pick<StaffFileView, "path" | "version"> & { workId: string }) =>
  pagesOrigin + address(file, "page") + "&trial=1";
/** ファイルの中身（文字）を読む場所。 */
export const fileUrl = (file: StaffFileView) => address(file, "file");
/** ファイルを端末に保存する場所。 */
export const saveUrl = (file: StaffFileView) => address(file, "file") + "&download=1";

const depth = (path: string) => path.split("/").length;
const isMain = (path: string) => /(?:^|\/)(?:index\.html?|本文\.md)$/iu.test(path);

/** 先に開くファイル。動くもの、文書、そのほかの順。同じ種類なら、本体らしい名前、浅い場所、新しいものの順。 */
export function firstFile(files: readonly StaffFileView[]): StaffFileView | undefined {
  const order = { page: 0, document: 1, other: 2 };
  return [...files].sort(
    (a, b) =>
      order[staffFileKind(a.path)] - order[staffFileKind(b.path)] ||
      Number(isMain(b.path)) - Number(isMain(a.path)) ||
      depth(a.path) - depth(b.path) ||
      b.updatedAt.localeCompare(a.updatedAt),
  )[0];
}

/** ファイルの名前（フォルダを除く）。 */
export const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/** 使っていて出たエラーを、社員に直してもらう頼みの文（T-103）。利用者が、見て、直して、送る。 */
export function faultAsk(file: Pick<StaffFileView, "path" | "version">, errors: readonly StaffPageError[]) {
  return [
    `「${baseName(file.path)}」を使っていたら、エラーが出ました。直してください。`,
    "",
    "出たエラー：",
    ...errors.map(
      ({ message, line }) => `・${message.replace(/\s+/g, " ")}${line ? `（${file.version}版目の${line}行目）` : ""}`,
    ),
  ].join("\n");
}

/** できたものの呼び方。頼みの言葉（古い順）から見分け、見分けられなければファイルの名前で呼ぶ。 */
export function nameOf(file: StaffFileView, title: string, runs: readonly Pick<StaffRunView, "ask">[]) {
  const kind = staffFileKind(file.path);
  if (kind === "document") return "文書";
  if (kind === "page") {
    for (const words of [title, ...runs.map(({ ask }) => ask), file.path]) {
      const known = /ゲーム|アプリ|ページ/u.exec(words)?.[0];
      if (known) return known;
    }
  }
  return baseName(file.path);
}
