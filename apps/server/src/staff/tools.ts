import { StaffTool, type StaffFileView, type StaffRunId, type StaffWorkId, type UserId } from "@aurora/contracts";
import { z } from "zod";
import type { Queryable } from "../db/types.ts";
import { fileCharLimit, fileCountLimit } from "./persona.ts";
import { latestFiles, readFile } from "./records.ts";
import { charCount, cut } from "./request.ts";

/** パスの段の数の上限。 */
const depthLimit = 4;
/** パスの字数の上限。 */
const pathCharLimit = 120;

/** パスの決まり（土台。名前の中身は調べない）。違反のときは、モデルに返す理由を返す。 */
export function pathProblem(path: string): string | undefined {
  if (path.length < 1 || charCount(path) > pathCharLimit) return `パスは1〜${pathCharLimit}字です。`;
  // eslint-disable-next-line no-control-regex -- 制御文字を見つけるための正規表現。
  if (/[\u0000-\u001f\u007f]/u.test(path)) return "パスに制御文字は使えません。";
  if (path.includes("\\")) return "パスの区切りは / です。\\ は使えません。";
  if (path.startsWith("/")) return "パスは / で始められません。作品の中の場所を書いてください。";
  const parts = path.split("/");
  if (parts.length > depthLimit) return `パスの深さは${depthLimit}段までです。`;
  if (parts.some((part) => part === "")) return "パスに空の段は使えません（// や、終わりの / など）。";
  if (parts.some((part) => part === "." || part === "..")) return "パスに . と .. の段は使えません。";
  return undefined;
}

/** 道具を実行する範囲。本人の、この作品だけ。 */
export interface ToolScope {
  userId: UserId;
  workId: StaffWorkId;
  runId: StaffRunId;
  at: string;
}

/** 道具の返事。content はモデルに返す文。file は新しい版ができたときだけ入る。 */
export interface ToolResult {
  tool: string;
  path?: string;
  ok: boolean;
  content: string;
  file?: StaffFileView;
}

const PathArgs = z.object({ path: z.string() });
const WriteArgs = z.object({ path: z.string(), content: z.string() });
const EditArgs = z.object({ path: z.string(), old_text: z.string(), new_text: z.string() });

const fail = (tool: string, content: string, path?: string): ToolResult => ({
  tool,
  ...(path === undefined ? {} : { path }),
  ok: false,
  content,
});

/** モデルが書いた引数を読む。読めないときは、モデルに返す理由を返す。 */
export function readArgs<T>(schema: z.ZodType<T>, raw: string): { ok: true; value: T } | { ok: false; reason: string } {
  let value: unknown;
  try {
    value = JSON.parse(raw.trim() === "" ? "{}" : raw);
  } catch {
    return { ok: false, reason: "引数を JSON として読めませんでした。" };
  }
  const parsed = schema.safeParse(value);
  if (parsed.success) return { ok: true, value: parsed.data };
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".") || "引数"))];
  return { ok: false, reason: `引数が正しくありません（${fields.join("、")}）。` };
}

/** 同じ文が、いくつの場所にあるか。重なる場所も数える（どこを直すか決まらないので）。 */
function occurrences(text: string, part: string) {
  let count = 0;
  for (let index = text.indexOf(part); index !== -1; index = text.indexOf(part, index + 1)) count++;
  return count;
}

/** 新しい版を足す。作品の更新時刻も進める。 */
async function saveVersion(tx: Queryable, scope: ToolScope, path: string, content: string, version: number) {
  await tx.query(
    `insert into staff_files (user_id, work_id, path, version, content, run_id, created_at)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [scope.userId, scope.workId, path, version, content, scope.runId, scope.at],
  );
  await tx.query("update staff_works set updated_at = $3 where user_id = $1 and id = $2", [
    scope.userId,
    scope.workId,
    scope.at,
  ]);
  const file: StaffFileView = {
    workId: scope.workId,
    path,
    version,
    chars: charCount(content),
    updatedAt: scope.at,
  };
  return file;
}

async function listFiles(tx: Queryable, scope: ToolScope): Promise<ToolResult> {
  const files = await latestFiles(tx, scope.userId, [scope.workId]);
  if (files.length === 0) return { tool: "list_files", ok: true, content: "まだファイルはありません。" };
  const lines = files.map(({ path, version, chars }) => `${path}（版${version}、${chars}字）`);
  return { tool: "list_files", ok: true, content: [`ファイルは${files.length}つです。`, ...lines].join("\n") };
}

async function readOne(tx: Queryable, scope: ToolScope, raw: string): Promise<ToolResult> {
  const args = readArgs(PathArgs, raw);
  if (!args.ok) return fail("read_file", args.reason);
  const { path } = args.value;
  const problem = pathProblem(path);
  if (problem) return fail("read_file", problem);
  const file = await readFile(tx, scope.userId, scope.workId, path);
  if (!file) return fail("read_file", `${path} はありません。list_files で一覧を見てください。`, path);
  const chars = charCount(file.content);
  const over = chars > fileCharLimit;
  const head = `${path}（版${file.version}、${chars}字）${over ? `。${fileCharLimit}字より先は切りました。` : ""}`;
  return { tool: "read_file", path, ok: true, content: `${head}\n${cut(file.content, fileCharLimit)}` };
}

async function writeOne(tx: Queryable, scope: ToolScope, raw: string): Promise<ToolResult> {
  const args = readArgs(WriteArgs, raw);
  if (!args.ok) return fail("write_file", args.reason);
  const { path, content } = args.value;
  const problem = pathProblem(path);
  if (problem) return fail("write_file", problem);
  if (charCount(content) > fileCharLimit) {
    return fail(
      "write_file",
      `中身は${fileCharLimit}字までです（いま${charCount(content)}字）。分けて書いてください。`,
      path,
    );
  }
  const prior = await readFile(tx, scope.userId, scope.workId, path);
  if (!prior) {
    const files = await latestFiles(tx, scope.userId, [scope.workId]);
    if (files.length >= fileCountLimit) {
      return fail("write_file", `1作品のファイルは${fileCountLimit}までです。今あるファイルに書いてください。`, path);
    }
  }
  const file = await saveVersion(tx, scope, path, content, (prior?.version ?? 0) + 1);
  return {
    tool: "write_file",
    path,
    ok: true,
    content: `${path} を${prior ? "書き換え" : "作り"}ました（版${file.version}、${file.chars}字）。`,
    file,
  };
}

async function editOne(tx: Queryable, scope: ToolScope, raw: string): Promise<ToolResult> {
  const args = readArgs(EditArgs, raw);
  if (!args.ok) return fail("edit_file", args.reason);
  const { path, old_text: oldText, new_text: newText } = args.value;
  const problem = pathProblem(path);
  if (problem) return fail("edit_file", problem);
  const prior = await readFile(tx, scope.userId, scope.workId, path);
  if (!prior) return fail("edit_file", `${path} はありません。list_files で一覧を見てください。`, path);
  if (oldText === "") return fail("edit_file", "old_text が空です。置き換える文を書いてください。", path);
  const count = occurrences(prior.content, oldText);
  if (count === 0) {
    return fail("edit_file", "old_text がファイルの中に見つかりません。read_file で今の文を確かめてください。", path);
  }
  if (count > 1) {
    return fail("edit_file", `old_text が${count}か所にあります。1か所に決まるよう、前後の文も含めてください。`, path);
  }
  const content = prior.content.replace(oldText, () => newText);
  if (charCount(content) > fileCharLimit) {
    return fail("edit_file", `直すと${fileCharLimit}字を超えます（${charCount(content)}字）。`, path);
  }
  const file = await saveVersion(tx, scope, path, content, prior.version + 1);
  return {
    tool: "edit_file",
    path,
    ok: true,
    content: `${path} を直しました（版${file.version}、${file.chars}字）。`,
    file,
  };
}

/**
 * モデルが呼んだ道具を、本人のこの作品の中で実行する。
 * 道具の失敗（ないファイル、直す文が見つからない、パスの決まり違反など）は、例外にせず、返事としてモデルに返す。
 */
export async function runTool(
  tx: Queryable,
  scope: ToolScope,
  call: { name: string; arguments: string },
): Promise<ToolResult> {
  const tool = StaffTool.safeParse(call.name);
  if (!tool.success) {
    const known = StaffTool.options.join("、");
    return fail(
      call.name.slice(0, 64),
      `${call.name.slice(0, 64)} という道具はありません。使える道具は ${known} です。`,
    );
  }
  switch (tool.data) {
    case "list_files":
      return listFiles(tx, scope);
    case "read_file":
      return readOne(tx, scope, call.arguments);
    case "write_file":
      return writeOne(tx, scope, call.arguments);
    case "edit_file":
      return editOne(tx, scope, call.arguments);
  }
}
