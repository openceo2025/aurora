import { HarbourWorkId, UserId, type HarbourWorkView, type StoragePort } from "@aurora/contracts";
import { z } from "zod";
import type { Db, Queryable } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import type { createGateway } from "../gateway/index.ts";
import { GenerationError, type Outcome } from "../jobs/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { harbourCommands } from "./commands.ts";
import { consultCommands, createConsultWorker } from "./consult.ts";
import { draftRequest, readDraft } from "./draft.ts";
import { foreignFragments } from "./foreign.ts";
import { recordCommands } from "./record-commands.ts";
import { readRecord } from "./record.ts";
import { readHarbour, workFor } from "./records.ts";

export { localHarbourStaff } from "./local-staff.ts";
export { localHarbourWriter } from "./local-writer.ts";
export { companyPersona } from "./record.ts";
export { registerHarbourPortraits } from "./portraits.ts";

export interface HarbourOptions {
  db: Db;
  ledger: Pick<ReturnType<typeof createLedger>, "changeCoinsIn">;
  /** 生成の関門。仕事を進める（workOne）のは呼び出し側。相談の返事は、内容をメモリだけに置く呼び出しで作る。 */
  generation: Pick<ReturnType<typeof createGateway>, "submit" | "get" | "submitPrivate" | "takePrivateText">;
  storage: Pick<StoragePort, "get">;
  /** 文章を書き、相談で話すモデル。 */
  model: string;
  now?: () => Date;
}

/** 生成の仕事の冪等キー。1作品に1つ。 */
export const draftKey = (workId: HarbourWorkId) => `harbour:${workId}:draft`;
/** 外国語の断片が混じった文章を書き直す仕事の冪等キー。1作品に1回まで（T-085）。 */
export const rewriteKey = (workId: HarbourWorkId) => `harbour:${workId}:rewrite`;

/** 文章の題・本文に混じった外国語の断片。依頼文にある語は許す。 */
function strays(work: Pick<HarbourWorkView, "brief">, draft: { title: string; body: string }) {
  return foreignFragments([draft.title, draft.body], work.brief);
}

const Drafting = z.object({ userId: UserId, id: HarbourWorkId });

export function createHarbour({ db, ledger, generation, storage, model, now = () => new Date() }: HarbourOptions) {
  const consults = createConsultWorker({ db, generation, model, now });

  async function readText(outcome: Outcome) {
    if (!outcome.ok) return undefined;
    const bytes = await storage.get(outcome.artifact.key);
    return bytes && Buffer.from(bytes).toString("utf8");
  }

  /** 生成の結果を作品に写す。作品の状態と出来事を、同じトランザクションで確定する。 */
  async function finish(userId: UserId, id: HarbourWorkId, outcome: Outcome) {
    const text = await readText(outcome);
    return db.transaction(async (tx) => {
      await tx.exec("set transaction isolation level read committed");
      const work = await workFor(tx, userId, id, true);
      if (work?.state !== "drafting") return false;
      const at = now().toISOString();
      const draft = text === undefined ? undefined : readDraft(work, text);
      // 書き直しても外国語の断片が残る文章は、街に出させない。
      if (draft && strays(work, draft).length === 0) {
        await tx.query(
          `update harbour_works set state = 'drafted', title = $3, body = $4, drafted_at = $5
           where user_id = $1 and id = $2`,
          [userId, id, draft.title, draft.body, at],
        );
      } else {
        await tx.query("update harbour_works set state = 'failed' where user_id = $1 and id = $2", [userId, id]);
      }
      const next = await workFor(tx, userId, id);
      if (!next) throw new Error("作品を読み直せませんでした。");
      await appendEvent(tx, userId, at, { type: "harbour.work_changed", work: next });
      return true;
    });
  }

  /** 文章の仕事を出す。同じ作品からは同じ依頼を作るので、ワーカーが重なっても仕事は1つにまとまる。 */
  async function submit(userId: UserId, id: HarbourWorkId, key: string) {
    const work: HarbourWorkView | undefined = await workFor(db, userId, id);
    if (work?.state !== "drafting") return false;
    try {
      await generation.submit(userId, key, draftRequest(work, model));
    } catch (error) {
      if (!(error instanceof GenerationError)) throw error;
      return finish(userId, id, { ok: false, code: error.code });
    }
    return true;
  }

  /** 最初の文章に外国語の断片が混じっていて、書き直しが要るか。 */
  async function needsRewrite(userId: UserId, id: HarbourWorkId, outcome: Outcome) {
    const text = await readText(outcome);
    if (text === undefined) return false;
    const work = await workFor(db, userId, id);
    if (work?.state !== "drafting") return false;
    const draft = readDraft(work, text);
    return draft !== undefined && strays(work, draft).length > 0;
  }

  /** 文章を作っている作品を1つ進める。進めたら true。 */
  async function advance(userId: UserId, id: HarbourWorkId): Promise<boolean> {
    const first = await generation.get(userId, draftKey(id));
    if (!first) return submit(userId, id, draftKey(id));
    if (!first.result) return false;
    if (!(await needsRewrite(userId, id, first.result))) return finish(userId, id, first.result);
    // 断片が混じった文章は、別の冪等キーで1回だけ書き直す。書き直しの結果で作品を決める。
    const second = await generation.get(userId, rewriteKey(id));
    if (!second) return submit(userId, id, rewriteKey(id));
    return second.result ? finish(userId, id, second.result) : false;
  }

  return {
    commands: { ...harbourCommands({ ledger }), ...consultCommands(), ...recordCommands({ ledger }) },
    /** 写しの harbour。航海記録（T-098）は、まだなければ null。 */
    read: async (tx: Queryable, userId: UserId) => ({
      ...(await readHarbour(tx, userId)),
      record: await readRecord(tx, userId),
    }),
    /** 文章を作っている作品か、社員の返事を待つ発言を1つ進める。進めたら true。 */
    async workOne(): Promise<boolean> {
      const rows = z.array(Drafting).parse(
        await db.query(
          `select user_id as "userId", id from harbour_works where state = 'drafting'
             order by requested_at, user_id, id limit 50`,
        ),
      );
      for (const { userId, id } of rows) {
        if (await advance(userId, id)) return true;
      }
      return consults.workOne();
    },
  };
}
