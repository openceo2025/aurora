import {
  HarbourConsultId,
  HarbourTurnId,
  UserId,
  type CommandResult,
  type HarbourConsultId as ConsultId,
} from "@aurora/contracts";
import { z } from "zod";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import type { createGateway } from "../gateway/index.ts";
import { GenerationError } from "../jobs/types.ts";
import { commissionWork } from "./commands.ts";
import {
  briefFromPlan,
  consultRequest,
  exchangeLimit,
  foreignFix,
  hasForeignFragments,
  readReply,
  type ConsultMaterial,
  type ConsultReply,
} from "./consult-prompt.ts";
import {
  answeredTurns,
  consultFor,
  consultView,
  latestPlan,
  type ConsultRecord,
  type TurnRecord,
} from "./consult-records.ts";

// 港の社員との相談（T-091）。話すうちに、社員が質問（1回まで）・企画・要る物を示す。
// 社員の返事は、生成の関門の「内容をメモリだけに置く呼び出し」で作る。関門の仕事の記録に、相談の文を残さない。
// 内容の線引きはモデルに任せ、Aurora の側では発言も返事も止めない（01の0の5、T-095）。

type Gateway = Pick<ReturnType<typeof createGateway>, "submitPrivate" | "get" | "takePrivateText">;

/** 社員の返事を作る仕事の冪等キー。1つの発言に1つ。 */
export const talkKey = (consultId: ConsultId, turnId: HarbourTurnId) => `harbour:consult:${consultId}:${turnId}`;
/** 返事を作り直す仕事の冪等キー。1つの発言に1回まで。 */
export const retalkKey = (consultId: ConsultId, turnId: HarbourTurnId) => `${talkKey(consultId, turnId)}:again`;

const busy: CommandResult = { ok: false, code: "busy", message: "社員が返事を考えています。返事を待ってください。" };
/** T-095 より前に危機の判定で止めた相談（状態 crisis）は、閉じたままにする。 */
const closed: CommandResult = {
  ok: false,
  code: "locked",
  message: "この相談は閉じています。新しい相談を始めてください。",
};

/** 話せないときの断り。話せるなら undefined。 */
function talkRefusal(consult: ConsultRecord): CommandResult | undefined {
  if (consult.state === "waiting") return busy;
  if (consult.state === "crisis") return closed;
  if (consult.state === "commissioned") {
    return { ok: false, code: "locked", message: "この相談は、企画で作品を頼みました。新しい相談を始めてください。" };
  }
  if (answeredTurns(consult).length >= exchangeLimit) {
    return {
      ok: false,
      code: "locked",
      message: "相談はここまでです。企画で作品を頼むか、新しい相談を始めてください。",
    };
  }
  return undefined;
}

async function emitConsult(context: CommandContext, id: ConsultId) {
  const consult = await consultFor(context.tx, context.userId, id);
  if (!consult) throw new Error("相談を読み直せませんでした。");
  await context.emit({ type: "harbour.consult_changed", consult: consultView(consult) });
}

// どの命令も、命令の受付（dispatch）が開いた1つのトランザクションの中で、状態と出来事を変える。
export function consultCommands() {
  return {
    "harbour.talk": commandHandler("harbour.talk", async (command, context) => {
      // 会社の設立はまだ端末の記録にある。サーバーで話せるのは、最初の制作室の社員だけ。
      if (command.companyId !== "studio") return failure("not_found");
      const { tx, userId, at } = context;
      const done: CommandResult = { ok: true, data: { consultId: command.consultId, turnId: command.turnId } };
      const consult = await consultFor(tx, userId, command.consultId, true);
      if (consult) {
        if (consult.companyId !== command.companyId) return failure("invalid");
        const prior = consult.turns.find(({ id }) => id === command.turnId);
        // 同じ番号の再送は、何も足さない。返事を作れなかった発言は文を消したので、内容は比べない。
        if (prior) return prior.say === "" || prior.say === command.text ? done : failure("invalid");
        const refusal = talkRefusal(consult);
        if (refusal) return refusal;
      } else {
        await tx.query(
          `insert into harbour_consults (user_id, id, company_id, state, started_at, updated_at)
           values ($1, $2, $3, 'waiting', $4, $4)`,
          [userId, command.consultId, command.companyId, at],
        );
      }
      await tx.query(
        `insert into harbour_consult_turns (user_id, consult_id, id, seq, state, say, said_at)
         values ($1, $2, $3, $4, 'waiting', $5, $6)`,
        [userId, command.consultId, command.turnId, (consult?.turns.at(-1)?.seq ?? 0) + 1, command.text, at],
      );
      await tx.query(
        "update harbour_consults set state = 'waiting', notice = null, updated_at = $3 where user_id = $1 and id = $2",
        [userId, command.consultId, at],
      );
      // 写しには、返事まで済んだ発言だけを入れる。いまは、社員が考えていることだけを伝える。
      await emitConsult(context, command.consultId);
      return done;
    }),

    "harbour.accept_plan": commandHandler("harbour.accept_plan", async (command, context) => {
      const { tx, userId, at } = context;
      const accepted: CommandResult = { ok: true, data: { consultId: command.consultId, workId: command.workId } };
      const consult = await consultFor(tx, userId, command.consultId, true);
      if (!consult) return failure("not_found");
      // 企画で頼んだあとの再送は、同じ作品なら何も足さない。
      if (consult.state === "commissioned") return consult.workId === command.workId ? accepted : failure("invalid");
      if (consult.state === "waiting") return busy;
      if (consult.state === "crisis") return closed;
      const plan = latestPlan(consult);
      if (!plan) return { ok: false, code: "locked", message: "まだ企画がありません。" };
      const work = { workId: command.workId, companyId: consult.companyId, kind: "text" as const };
      if ((await commissionWork(context, { ...work, brief: briefFromPlan(plan) })) !== "created") {
        return failure("invalid");
      }
      await tx.query(
        `update harbour_consults set state = 'commissioned', work_id = $3, notice = null, updated_at = $4
         where user_id = $1 and id = $2`,
        [userId, consult.id, command.workId, at],
      );
      await emitConsult(context, consult.id);
      return accepted;
    }),
  };
}

/** 返事を待つ発言の結末。返事を作れなければ failed（理由は問わない）。 */
type Finish = { kind: "answered"; reply: ConsultReply } | { kind: "failed" };
const failed: Finish = { kind: "failed" };

const Waiting = z.object({ userId: UserId, consultId: HarbourConsultId, id: HarbourTurnId });

export function createConsultWorker({
  db,
  generation,
  model,
  now,
}: {
  db: Db;
  generation: Gateway;
  model: string;
  now: () => Date;
}) {
  function context(consult: ConsultRecord) {
    const answered = answeredTurns(consult);
    return {
      questionUsed: answered.some((turn) => turn.question !== undefined),
      suggested: answered.flatMap((turn) => (turn.suggest ? [turn.suggest] : [])),
    };
  }

  function material(consult: ConsultRecord, turn: TurnRecord, fix?: string): ConsultMaterial {
    const answered = answeredTurns(consult);
    const plan = latestPlan(consult);
    return {
      history: answered.map(({ say, reply }) => ({ say, reply })),
      ...(plan && { plan }),
      say: turn.say,
      ...context(consult),
      last: answered.length + 1 >= exchangeLimit,
      ...(fix && { fix }),
    };
  }

  /** 外国語の断片として数えない語の元。利用者が使った言葉（「CSV」「GitHub」など）は許す。 */
  const spoken = (consult: ConsultRecord) => consult.turns.map(({ say }) => say).join("\n");

  /** 発言の結末を写す。発言・相談の状態と出来事を、同じトランザクションで確定する。 */
  async function finish(userId: UserId, consultId: ConsultId, turnId: HarbourTurnId, result: Finish) {
    return db.transaction(async (tx) => {
      await tx.exec("set transaction isolation level read committed");
      const consult = await consultFor(tx, userId, consultId, true);
      if (consult?.turns.find(({ id }) => id === turnId)?.state !== "waiting") return false;
      const at = now().toISOString();
      const key = [userId, consultId, turnId];
      if (result.kind === "answered") {
        const { reply, question, plan, suggest } = result.reply;
        await tx.query(
          `update harbour_consult_turns
           set state = 'answered', reply = $4, question = $5, plan = $6, suggest = $7, replied_at = $8
           where user_id = $1 and consult_id = $2 and id = $3`,
          [
            ...key,
            reply,
            question ? JSON.stringify(question) : null,
            plan ? JSON.stringify(plan) : null,
            suggest ?? null,
            at,
          ],
        );
        await tx.query(
          "update harbour_consults set state = 'open', notice = null, updated_at = $3 where user_id = $1 and id = $2",
          [userId, consultId, at],
        );
      } else {
        // 返事を作れなかった発言は、文を消して、作れなかった事実だけを残す。
        await tx.query(
          `update harbour_consult_turns set state = 'failed', say = '' where user_id = $1 and consult_id = $2 and id = $3`,
          key,
        );
        await tx.query(
          `update harbour_consults set state = 'open', notice = 'failed', updated_at = $3 where user_id = $1 and id = $2`,
          [userId, consultId, at],
        );
      }
      const next = await consultFor(tx, userId, consultId);
      if (!next) throw new Error("相談を読み直せませんでした。");
      await appendEvent(tx, userId, at, { type: "harbour.consult_changed", consult: consultView(next) });
      return true;
    });
  }

  /** 返事の仕事を出す。同じ発言からは同じ依頼を作るので、ワーカーが重なっても仕事は1つにまとまる。 */
  async function submit(userId: UserId, consult: ConsultRecord, turn: TurnRecord, key: string, fix?: string) {
    try {
      await generation.submitPrivate(userId, key, consultRequest(material(consult, turn, fix), model));
    } catch (error) {
      if (!(error instanceof GenerationError)) throw error;
      return finish(userId, consult.id, turn.id, failed);
    }
    return true;
  }

  /** 仕事の結果の文を受け取って読む。文はメモリから1回だけ受け取れる。 */
  async function take(userId: UserId, consult: ConsultRecord, key: string) {
    const text = await generation.takePrivateText(userId, key);
    return text === undefined ? undefined : readReply(text, context(consult));
  }

  /** 返事を待つ発言を1つ進める。進めたら true。 */
  async function advance(userId: UserId, consultId: ConsultId, turnId: HarbourTurnId): Promise<boolean> {
    const consult = await consultFor(db, userId, consultId);
    const turn = consult?.turns.find(({ id }) => id === turnId);
    if (!consult || turn?.state !== "waiting") return false;

    // 作り直しを頼んだあとは、作り直した返事で決める。断片が残っても、返事は出す。
    const again = await generation.get(userId, retalkKey(consultId, turnId));
    if (again) {
      if (!again.result) return false;
      if (!again.result.ok) return finish(userId, consultId, turnId, failed);
      const reply = await take(userId, consult, retalkKey(consultId, turnId));
      return finish(userId, consultId, turnId, reply ? { kind: "answered", reply } : failed);
    }

    const first = await generation.get(userId, talkKey(consultId, turnId));
    if (!first) return submit(userId, consult, turn, talkKey(consultId, turnId));
    if (!first.result) return false;
    if (!first.result.ok) return finish(userId, consultId, turnId, failed);
    const reply = await take(userId, consult, talkKey(consultId, turnId));
    if (!reply) return finish(userId, consultId, turnId, failed);
    // 外国語の断片が混じった返事だけ、1回作り直す（品質のため）。
    if (hasForeignFragments(reply, spoken(consult))) {
      return submit(userId, consult, turn, retalkKey(consultId, turnId), foreignFix);
    }
    return finish(userId, consultId, turnId, { kind: "answered", reply });
  }

  return {
    /** 返事を待つ発言を1つ進める。進めたら true。 */
    async workOne(): Promise<boolean> {
      const rows = z.array(Waiting).parse(
        await db.query(
          `select user_id as "userId", consult_id as "consultId", id from harbour_consult_turns
           where state = 'waiting' order by said_at, user_id, consult_id, id limit 50`,
        ),
      );
      for (const { userId, consultId, id } of rows) {
        if (await advance(userId, consultId, id)) return true;
      }
      return false;
    },
  };
}
