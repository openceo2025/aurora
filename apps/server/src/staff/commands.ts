import { harbourReleaseCoins, type HarbourCompanyId, type StaffRunId, type UserId } from "@aurora/contracts";
import { z } from "zod";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";
import type { Queryable } from "../db/types.ts";
import type { createLedger } from "../ledger/index.ts";
import type { StaffPersona } from "./persona.ts";
import {
  latestFiles,
  pastRuns,
  runFor,
  runViewFor,
  trialsFor,
  waitingQuestion,
  workFor,
  workViewFor,
} from "./records.ts";
import { openingMessage, workTitle } from "./request.ts";
import { keepTrial } from "./trial.ts";

/** 続きの頼みに渡す、前の頼みと報告の数。 */
const historyLimit = 3;

/** 会社の社員の人格を読む。その会社がなければ undefined（頼みは not_found）。 */
export type PersonaSource = (
  tx: Queryable,
  userId: UserId,
  companyId: HarbourCompanyId,
) => Promise<StaffPersona | undefined>;

/** 作品を街に出したお祝いの冪等キー。1作に1つ。 */
export const staffReleaseKey = (workId: string) => `staff:${workId}:release`;

/** 1回の頼みで、口を挟める回数（T-099）。 */
export const staffSayLimit = 10;

/** 利用者1人が同時に進められる頼みの数（T-104）。社員ごとには1つ。 */
export const staffRunLimit = 3;

/** 進めていない頼みへの、口を挟む・答える命令の断り。 */
const finished = {
  ok: false as const,
  code: "not_accepted" as const,
  message: "社員はもう作業を終えています。続きを頼めます。",
};

async function runChanged(context: CommandContext, runId: StaffRunId) {
  await context.emit({ type: "staff.run_changed", run: await runViewFor(context.tx, context.userId, runId) });
}

// どの命令も、命令の受付（dispatch）が開いた1つのトランザクションの中で、状態と出来事を変える。
export function staffCommands({
  personas,
  ledger,
}: {
  personas: PersonaSource;
  /** 作品を街に出す（staff.release）のお祝い。省くと、街に出す命令を受け付けない。 */
  ledger?: Pick<ReturnType<typeof createLedger>, "changeCoinsIn">;
}) {
  return {
    "staff.ask": commandHandler("staff.ask", async (command, context) => {
      const { tx, userId, at } = context;
      const persona = await personas(tx, userId, command.companyId);
      if (!persona) return failure("not_found");
      const done = { ok: true as const, data: { runId: command.runId, workId: command.workId } };

      // 同じ頼みの番号の再送（命令の番号を替えたものも）は、1回として扱う。中身が違えば断る。
      const prior = await runFor(tx, userId, command.runId, true);
      if (prior) {
        const same =
          prior.workId === command.workId && prior.companyId === command.companyId && prior.ask === command.text;
        return same ? done : failure("invalid");
      }
      const work = await workFor(tx, userId, command.workId, true);
      if (work && work.companyId !== command.companyId) return failure("invalid");

      // 社員ごとに、進める頼みは1つ。
      const [busy] = await tx.query(
        "select id from staff_runs where user_id = $1 and company_id = $2 and state = 'working' for update",
        [userId, command.companyId],
      );
      if (busy) {
        return {
          ok: false,
          code: "busy",
          message: "社員はいま別の頼みを進めています。終わるか、止めてから頼んでください。",
        };
      }
      // 利用者ごとの同時の数（T-104）。命令の受付は利用者ごとに順に通る（dispatch の錠）ので、数えてから足しても重ならない。
      const [working] = await tx.query<{ count: number }>(
        "select count(*)::int as count from staff_runs where user_id = $1 and state = 'working'",
        [userId],
      );
      if ((working?.count ?? 0) >= staffRunLimit) {
        return {
          ok: false,
          code: "locked",
          message: `いまは${staffRunLimit}人まで同時に働けます。だれかの仕事が終わるか、止めてから頼んでください。`,
        };
      }

      const title = work?.title ?? workTitle(command.text);
      const past = work ? await pastRuns(tx, userId, work.id, historyLimit) : [];
      if (work) {
        await tx.query("update staff_works set updated_at = $3 where user_id = $1 and id = $2", [userId, work.id, at]);
      } else {
        await tx.query(
          `insert into staff_works (user_id, id, company_id, title, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $5)`,
          [userId, command.workId, command.companyId, title, at],
        );
      }
      await tx.query(
        `insert into staff_runs (user_id, id, work_id, company_id, state, ask, persona, started_at, updated_at)
         values ($1, $2, $3, $4, 'working', $5, $6, $7, $7)`,
        [userId, command.runId, command.workId, command.companyId, command.text, JSON.stringify(persona), at],
      );
      await tx.query(
        `insert into staff_messages (user_id, run_id, seq, role, content, created_at)
         values ($1, $2, 1, 'user', $3, $4)`,
        [userId, command.runId, openingMessage(command.text, title, past), at],
      );
      // 画面は出来事だけで追えるよう、作品（新しい作品か、続きを頼んだ作品）を先に知らせる（T-098）。
      await context.emit({ type: "staff.work_changed", work: await workViewFor(tx, userId, command.workId) });
      await runChanged(context, command.runId);
      return done;
    }),

    "staff.stop": commandHandler("staff.stop", async (command, context) => {
      const run = await runFor(context.tx, context.userId, command.runId, true);
      if (!run) return failure("not_found");
      const done = { ok: true as const, data: { runId: run.id } };
      // 終わった頼みへの再送は、何も変えない。
      if (run.state !== "working") return done;
      await context.tx.query(
        `update staff_runs set state = 'stopped', stop_reason = 'user', updated_at = $3
         where user_id = $1 and id = $2`,
        [context.userId, run.id, context.at],
      );
      await runChanged(context, run.id);
      return done;
    }),

    // 口を挟む（T-099）。言葉は、受けたときの「出した呼び出しの数＋1」回目の呼び出しで渡す。
    // ワーカーは呼び出しを出す前に、頼みの行を押さえて数を進めるので、すでに出した呼び出しの依頼は変わらない。
    "staff.say": commandHandler("staff.say", async (command, context) => {
      const { tx, userId, at } = context;
      const run = await runFor(tx, userId, command.runId, true);
      if (!run) return failure("not_found");
      if (run.state !== "working") return finished;
      const [row] = await tx.query(
        `select count(*) filter (where role = 'user' and for_call is not null)::int as said, max(seq)::int as seq
         from staff_messages where user_id = $1 and run_id = $2`,
        [userId, run.id],
      );
      const { said, seq } = z.object({ said: z.number().int(), seq: z.number().int() }).parse(row);
      if (said >= staffSayLimit) {
        return { ok: false, code: "locked", message: `1回の頼みで口を挟めるのは${staffSayLimit}回までです。` };
      }
      await tx.query(
        `insert into staff_messages (user_id, run_id, seq, role, content, for_call, created_at)
         values ($1, $2, $3, 'user', $4, $5, $6)`,
        [userId, run.id, seq + 1, command.text, run.startedCalls + 1, at],
      );
      await tx.query("update staff_runs set updated_at = $3 where user_id = $1 and id = $2", [userId, run.id, at]);
      await runChanged(context, run.id);
      return { ok: true, data: { runId: run.id } };
    }),

    // 質問に答える（T-099）。答えはワーカーが道具の返事にして、社員に返す。期限を過ぎていても、返す前なら受ける。
    "staff.answer": commandHandler("staff.answer", async (command, context) => {
      const { tx, userId, at } = context;
      const run = await runFor(tx, userId, command.runId, true);
      if (!run) return failure("not_found");
      if (run.state !== "working") return finished;
      const question = await waitingQuestion(tx, userId, run.id, true);
      if (!question) {
        return { ok: false, code: "not_accepted", message: "答えを待っている質問はありません。" };
      }
      await tx.query(
        `update staff_questions set answer = $5, answered_by = $6, answered_at = $7
         where user_id = $1 and run_id = $2 and reply_to = $3 and call_index = $4`,
        [
          userId,
          run.id,
          question.replyTo,
          question.callIndex,
          command.text ?? question.recommended,
          command.text === undefined ? "omakase" : "owner",
          at,
        ],
      );
      await tx.query("update staff_runs set updated_at = $3 where user_id = $1 and id = $2", [userId, run.id, at]);
      await runChanged(context, run.id);
      return { ok: true, data: { runId: run.id } };
    }),

    // 画面が動かした結果を受ける（T-103）。社員に返すのはワーカー。2つの画面が開いていても、使うのは最初の1つだけ。
    "staff.tried": commandHandler("staff.tried", async (command, context) => {
      const { tx, userId, at } = context;
      const run = await runFor(tx, userId, command.runId, true);
      if (!run) return failure("not_found");
      if (run.state !== "working") return finished;
      const trial = (await trialsFor(tx, userId, run.id)).find((one) => one.trial === command.trial);
      if (!trial) return failure("not_found");
      if (await keepTrial(tx, { userId, run, trial, report: command.report, at })) {
        await tx.query("update staff_runs set updated_at = $3 where user_id = $1 and id = $2", [userId, run.id, at]);
        await runChanged(context, run.id);
      }
      return { ok: true, data: { runId: run.id } };
    }),

    "staff.release": commandHandler("staff.release", async (command, context) => {
      if (!ledger) return failure("invalid");
      const { tx, userId, at } = context;
      const work = await workFor(tx, userId, command.workId, true);
      if (!work) return failure("not_found");
      const done = { ok: true as const, data: { workId: work.id } };
      // 街に出した作品への再送は、何も足さない（お祝いも1回だけ）。
      if (work.releasedAt) return done;
      const [working] = await tx.query(
        "select 1 from staff_runs where user_id = $1 and work_id = $2 and state = 'working'",
        [userId, work.id],
      );
      if (working) return { ok: false, code: "busy", message: "社員が作業を終えるまで待ってください。" };
      if ((await latestFiles(tx, userId, [work.id])).length === 0) {
        return { ok: false, code: "locked", message: "まだファイルがない作品は、街に出せません。" };
      }
      await tx.query("update staff_works set released_at = $3, updated_at = $3 where user_id = $1 and id = $2", [
        userId,
        work.id,
        at,
      ]);
      await ledger.changeCoinsIn(tx, userId, at, staffReleaseKey(work.id), {
        kind: "milestone",
        ref: `staff:${work.id}`,
        coins: harbourReleaseCoins,
      });
      await context.emit({ type: "staff.work_changed", work: await workViewFor(tx, userId, work.id) });
      return { ok: true, data: { workId: work.id, coins: harbourReleaseCoins } };
    }),
  };
}
