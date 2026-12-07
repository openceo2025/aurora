import type { HarbourWorkId } from "@aurora/contracts";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { workFor } from "./records.ts";

type Ledger = Pick<ReturnType<typeof createLedger>, "changeCoinsIn">;

/** 街に出したお祝い。港の画面（game.ts の release）と同じ額。決めるのはサーバー。 */
export const releaseReward = 120;

export const releaseKey = (workId: HarbourWorkId) => `harbour:${workId}:release`;

async function changed(context: CommandContext, workId: HarbourWorkId) {
  const work = await workFor(context.tx, context.userId, workId);
  if (!work) throw new Error("作品を読み直せませんでした。");
  await context.emit({ type: "harbour.work_changed", work });
}

// どの命令も、命令の受付（dispatch）が開いた1つのトランザクションの中で、状態・台帳・出来事を変える。
export function harbourCommands({ ledger }: { ledger: Ledger }) {
  return {
    "harbour.commission": commandHandler("harbour.commission", async (command, context) => {
      // 会社の設立はまだ端末の記録にある。サーバーにある会社は、最初の制作室だけ。
      if (command.companyId !== "studio") return failure("not_found");
      const prior = await workFor(context.tx, context.userId, command.workId, true);
      if (prior) {
        // 命令の番号を替えた再送（再読み込みのあとなど）は、同じ作品を返して何も足さない。
        const same =
          prior.companyId === command.companyId && prior.kind === command.kind && prior.brief === command.brief;
        return same ? { ok: true, data: { workId: prior.id } } : failure("invalid");
      }
      await context.tx.query(
        `insert into harbour_works (user_id, id, company_id, kind, brief, state, requested_at)
         values ($1, $2, $3, $4, $5, 'drafting', $6)`,
        [context.userId, command.workId, command.companyId, command.kind, command.brief, context.at],
      );
      await changed(context, command.workId);
      return { ok: true, data: { workId: command.workId } };
    }),

    "harbour.edit": commandHandler("harbour.edit", async (command, context) => {
      const work = await workFor(context.tx, context.userId, command.workId, true);
      if (!work) return failure("not_found");
      if (work.state === "drafting") return { ok: false, code: "busy", message: "文章ができるまで待ってください。" };
      if (work.state !== "drafted") {
        return { ok: false, code: "locked", message: "この作品はいま直せません。" };
      }
      if (work.title === command.title && work.body === command.body) {
        return { ok: true, data: { workId: work.id } };
      }
      await context.tx.query("update harbour_works set title = $3, body = $4 where user_id = $1 and id = $2", [
        context.userId,
        work.id,
        command.title,
        command.body,
      ]);
      await changed(context, work.id);
      return { ok: true, data: { workId: work.id } };
    }),

    "harbour.release": commandHandler("harbour.release", async (command, context) => {
      const work = await workFor(context.tx, context.userId, command.workId, true);
      if (!work) return failure("not_found");
      // 街に出した作品への再送は、何も足さない（お祝いも1回だけ）。
      if (work.state === "released") return { ok: true, data: { workId: work.id } };
      if (work.state === "drafting") return { ok: false, code: "busy", message: "文章ができるまで待ってください。" };
      if (work.state !== "drafted") return { ok: false, code: "locked", message: "この作品は街に出せません。" };
      await context.tx.query(
        "update harbour_works set state = 'released', released_at = $3 where user_id = $1 and id = $2",
        [context.userId, work.id, context.at],
      );
      await ledger.changeCoinsIn(context.tx, context.userId, context.at, releaseKey(work.id), {
        kind: "milestone",
        ref: `harbour:${work.id}`,
        coins: releaseReward,
      });
      await changed(context, work.id);
      return { ok: true, data: { workId: work.id, coins: releaseReward } };
    }),
  };
}
