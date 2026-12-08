import { StaffRunId, UserId, type StaffStopReason, type StoragePort, type ToolCall } from "@aurora/contracts";
import { z } from "zod";
import type { Db, Queryable } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import type { createGateway } from "../gateway/index.ts";
import { ToolTurn } from "../gateway/requests.ts";
import { GenerationError, type Outcome } from "../jobs/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { staffCommands, type PersonaSource } from "./commands.ts";
import { firstStaff, replyCharLimit, type StaffPersona } from "./persona.ts";
import { messagesFor, readStaff, runFor, runViewFor, type MessageRow } from "./records.ts";
import { cut, staffRequest } from "./request.ts";
import { runTool, type ToolResult } from "./tools.ts";

export { localStaffModel } from "./local-model.ts";
export { staffReleaseKey, type PersonaSource } from "./commands.ts";
export { firstStaff, staffInstructions, staffMarker, staffTools, type StaffPersona } from "./persona.ts";

/** 1回の頼みの上限（docs/07-architecture.md の8）。 */
export interface StaffLimits {
  /** モデルの呼び出しの回数。 */
  calls: number;
  /** 1回の返事で実行する道具の数。超えた分は実行せず、失敗の返事を返す。 */
  toolsPerReply: number;
  /** 原価の上限（マイクロドル）。 */
  costMicroUsd: number;
  /** 次の呼び出しの原価の見込み（マイクロドル）。これを足して上限を超えるなら、呼ばずに止める。 */
  callEstimateMicroUsd: number;
}

export const staffLimits: StaffLimits = {
  calls: 12,
  toolsPerReply: 8,
  costMicroUsd: 50_000,
  callEstimateMicroUsd: 5_000,
};

/** 1回の返事の道具の呼び出しを、記録する数の上限（関門の依頼の形と同じ）。 */
const recordedCallLimit = 16;
/** 道具を呼んだ返事の本文を、記録する字数の上限。 */
const noteCharLimit = 8000;

export interface StaffOptions {
  db: Db;
  /** 生成の関門。仕事を進める（workOne）のは呼び出し側。 */
  generation: Pick<ReturnType<typeof createGateway>, "submit" | "get">;
  storage: Pick<StoragePort, "get">;
  /** 社員が使うモデル。 */
  model: string;
  /**
   * 会社の社員の人格を読む（ログインした港では、航海記録の会社。T-098）。
   * 省くと、最初の制作室（studio）だけに persona の社員がいる。
   */
  personas?: PersonaSource;
  /** personas を省いたときの、最初の制作室の社員。T-098 より前の頼みにも使う。 */
  persona?: StaffPersona;
  /** 作品を街に出す（staff.release）のお祝いを付ける台帳。省くと、街に出す命令を受け付けない。 */
  ledger?: Pick<ReturnType<typeof createLedger>, "changeCoinsIn">;
  limits?: Partial<StaffLimits>;
  now?: () => Date;
}

/** 社員のモデルの呼び出しの冪等キー。頼みの n 回目の呼び出しに1つ。 */
export const staffCallKey = (runId: StaffRunId, n: number) => `staff:${runId}:${n}`;
const keyPattern = /^staff:([0-9a-f-]{36}):\d+$/u;

const Working = z.object({ userId: UserId, id: StaffRunId });

type Close = { state: "stopped"; reason: StaffStopReason } | { state: "failed"; failure: string };

/** 道具の結果をまだ返していない、最後の返事の呼び出し。 */
function nextCall(messages: readonly MessageRow[]) {
  const reply = messages.findLast(({ role }) => role === "assistant");
  if (!reply?.toolCalls?.length) return undefined;
  const answered = new Set(
    messages.filter(({ role, replyTo }) => role === "tool" && replyTo === reply.seq).map(({ callIndex }) => callIndex),
  );
  const index = reply.toolCalls.findIndex((_call, position) => !answered.has(position));
  const call = reply.toolCalls[index];
  return call ? { reply: reply.seq, index, call } : undefined;
}

const calls = (messages: readonly MessageRow[]) => messages.filter(({ role }) => role === "assistant").length;

/**
 * 記録する呼び出し。1回の返事の中で呼び出しの番号が重なったら、あとのものに番号を付け直す
 * （道具の返事を番号で結ぶので、重なったままだと提供元が断る）。
 */
function uniqueCalls(turn: ToolTurn, seq: number): ToolCall[] {
  const seen = new Set<string>();
  return turn.toolCalls.slice(0, recordedCallLimit).map((call, index) => {
    const id = seen.has(call.id) ? `call_${seq}_${index}` : call.id;
    seen.add(id);
    return id === call.id ? call : { ...call, id };
  });
}

export function createStaff({
  db,
  generation,
  storage,
  model,
  persona = firstStaff,
  personas = async (_tx, _userId, companyId) => (companyId === "studio" ? persona : undefined),
  ledger,
  limits: overrides,
  now = () => new Date(),
}: StaffOptions) {
  const limits: StaffLimits = { ...staffLimits, ...overrides };

  /** 進めている頼みの行を押さえる。ほかのワーカーが押さえていれば、待たずに飛ばす。 */
  async function lockWorking(tx: Queryable, userId: UserId, runId: StaffRunId) {
    await tx.exec("set transaction isolation level read committed");
    const [row] = await tx.query(
      "select id from staff_runs where user_id = $1 and id = $2 and state = 'working' for update skip locked",
      [userId, runId],
    );
    return row !== undefined;
  }

  async function changed(tx: Queryable, userId: UserId, runId: StaffRunId, at: string) {
    await appendEvent(tx, userId, at, { type: "staff.run_changed", run: await runViewFor(tx, userId, runId) });
  }

  /** 頼みを止めるか、失敗で終える。 */
  async function close(userId: UserId, runId: StaffRunId, how: Close) {
    return db.transaction(async (tx) => {
      if (!(await lockWorking(tx, userId, runId))) return false;
      const at = now().toISOString();
      await tx.query(
        `update staff_runs set state = $3, stop_reason = $4, failure = $5, updated_at = $6
         where user_id = $1 and id = $2`,
        [
          userId,
          runId,
          how.state,
          how.state === "stopped" ? how.reason : null,
          how.state === "failed" ? how.failure : null,
          at,
        ],
      );
      await changed(tx, userId, runId, at);
      return true;
    });
  }

  /** 最後の返事で呼ばれた道具を1つ実行する。道具の返事・ファイルの版・出来事を、同じトランザクションで足す。 */
  async function useTool(userId: UserId, runId: StaffRunId, reply: number, index: number) {
    return db.transaction(async (tx) => {
      if (!(await lockWorking(tx, userId, runId))) return false;
      const run = await runFor(tx, userId, runId);
      const messages = await messagesFor(tx, userId, runId);
      const next = nextCall(messages);
      // ほかのワーカーが先に実行していたら、何もしない（同じ呼び出しを二度実行しない）。
      if (!run || next?.reply !== reply || next.index !== index) return false;
      const at = now().toISOString();
      const result: ToolResult =
        index < limits.toolsPerReply
          ? await runTool(tx, { userId, workId: run.workId, runId, at }, next.call)
          : {
              tool: next.call.name,
              ok: false,
              content: `1回の返事で使える道具は${limits.toolsPerReply}つまでです。この呼び出しは実行していません。要るなら、次の返事で呼び直してください。`,
            };
      await tx.query(
        `insert into staff_messages
           (user_id, run_id, seq, role, content, reply_to, call_index, tool_call_id, tool, path, ok, created_at)
         values ($1, $2, $3, 'tool', $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          userId,
          runId,
          (messages.at(-1)?.seq ?? 0) + 1,
          result.content,
          reply,
          index,
          next.call.id,
          result.tool,
          result.path ?? null,
          result.ok,
          at,
        ],
      );
      await tx.query("update staff_runs set updated_at = $3 where user_id = $1 and id = $2", [userId, runId, at]);
      if (result.file) await appendEvent(tx, userId, at, { type: "staff.file_changed", file: result.file });
      await changed(tx, userId, runId, at);
      return true;
    });
  }

  /** n 回目の呼び出しの返事を記録する。道具を呼ばなかった返事は報告で、頼みは終わる。 */
  async function record(userId: UserId, runId: StaffRunId, n: number, turn: ToolTurn) {
    return db.transaction(async (tx) => {
      if (!(await lockWorking(tx, userId, runId))) return false;
      const messages = await messagesFor(tx, userId, runId);
      if (calls(messages) !== n - 1) return false;
      const at = now().toISOString();
      const seq = (messages.at(-1)?.seq ?? 0) + 1;
      const toolCalls = uniqueCalls(turn, seq);
      await tx.query(
        `insert into staff_messages (user_id, run_id, seq, role, content, tool_calls, created_at)
         values ($1, $2, $3, 'assistant', $4, $5, $6)`,
        [
          userId,
          runId,
          seq,
          cut(turn.text, noteCharLimit),
          toolCalls.length > 0 ? JSON.stringify(toolCalls) : null,
          at,
        ],
      );
      if (toolCalls.length > 0) {
        await tx.query("update staff_runs set updated_at = $3 where user_id = $1 and id = $2", [userId, runId, at]);
      } else {
        await tx.query(
          "update staff_runs set state = 'done', reply = $3, updated_at = $4 where user_id = $1 and id = $2",
          [userId, runId, cut(turn.text.trim(), replyCharLimit), at],
        );
      }
      await changed(tx, userId, runId, at);
      return true;
    });
  }

  /** この頼みの呼び出しで、ここまでにかかった原価（マイクロドル）。関門の仕事の記録から数える。 */
  async function spent(userId: UserId, runId: StaffRunId) {
    const [row] = await db.query(
      `select coalesce(sum(charged_micro_usd), 0)::text as spent from generation_jobs
       where user_id = $1 and starts_with(idempotency_key, $2)`,
      [userId, `staff:${runId}:`],
    );
    return Number(z.object({ spent: z.string() }).parse(row).spent);
  }

  /** 呼び出しの結果（置き場の JSON）を読む。読めなければ undefined。 */
  async function readTurn(outcome: Extract<Outcome, { ok: true }>) {
    const bytes = await storage.get(outcome.artifact.key);
    if (!bytes) return undefined;
    try {
      const turn = ToolTurn.safeParse(JSON.parse(Buffer.from(bytes).toString("utf8")));
      return turn.success ? turn.data : undefined;
    } catch {
      return undefined;
    }
  }

  /** 頼みを、次の1手だけ進める（呼び出しを出す、結果を受け取る、道具を1つ実行する、終える）。進めたら true。 */
  async function advance(userId: UserId, runId: StaffRunId): Promise<boolean> {
    const run = await runFor(db, userId, runId);
    if (run?.state !== "working") return false;
    const messages = await messagesFor(db, userId, runId);
    const next = nextCall(messages);
    if (next) return useTool(userId, runId, next.reply, next.index);

    const n = calls(messages) + 1;
    const key = staffCallKey(runId, n);
    const job = await generation.get(userId, key);
    if (!job) {
      // 上限で止める。それまでのファイルは残る。
      if (n > limits.calls) return close(userId, runId, { state: "stopped", reason: "limit" });
      if ((await spent(userId, runId)) + limits.callEstimateMicroUsd > limits.costMicroUsd) {
        return close(userId, runId, { state: "stopped", reason: "limit" });
      }
      try {
        // 人格は頼んだときのもの。同じ頼みからは同じ依頼を作るので、ワーカーが重なっても仕事は1つにまとまる。
        await generation.submit(userId, key, staffRequest(messages, run.persona ?? persona, model));
      } catch (error) {
        if (!(error instanceof GenerationError)) throw error;
        return close(userId, runId, { state: "failed", failure: error.code });
      }
      return true;
    }
    if (!job.result) return false;
    if (!job.result.ok) return close(userId, runId, { state: "failed", failure: job.result.code });
    const turn = await readTurn(job.result);
    if (!turn) return close(userId, runId, { state: "failed", failure: "provider_failed" });
    return record(userId, runId, n, turn);
  }

  return {
    commands: staffCommands({ personas, ledger }),
    read: (tx: Queryable, userId: UserId) => readStaff(tx, userId),
    /**
     * 生成の関門の canRun に渡す。止めた・終えた頼みの呼び出しは、提供元を呼ばずに stopped にする。
     * 社員の冪等キーでない仕事は、そのまま通す。
     */
    async canRun(userId: UserId, key: string): Promise<boolean> {
      if (!key.startsWith("staff:")) return true;
      const id = StaffRunId.safeParse(keyPattern.exec(key)?.[1]);
      if (!id.success) return false;
      const run = await runFor(db, userId, id.data);
      return run?.state === "working";
    },
    /** 進めている頼みを1つ、次の1手だけ進める。進めたら true。 */
    async workOne(): Promise<boolean> {
      const rows = z.array(Working).parse(
        await db.query(
          `select user_id as "userId", id from staff_runs where state = 'working'
           order by updated_at, user_id, id limit 50`,
        ),
      );
      for (const { userId, id } of rows) {
        if (await advance(userId, id)) return true;
      }
      return false;
    },
  };
}
