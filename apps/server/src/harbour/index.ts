import { HarbourBookId, UserId, type HarbourBookView, type StoragePort } from "@aurora/contracts";
import { z } from "zod";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import type { createGateway } from "../gateway/index.ts";
import { GenerationError, type Outcome } from "../jobs/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { harbourCommands } from "./commands.ts";
import { draftRequest, readDraft } from "./draft.ts";
import { bookFor, readHarbour } from "./records.ts";

export { localHarbourWriter } from "./local-writer.ts";

export interface HarbourOptions {
  db: Db;
  ledger: Pick<ReturnType<typeof createLedger>, "changeCoinsIn">;
  /** 生成の関門。仕事を進める（workOne）のは呼び出し側。 */
  generation: Pick<ReturnType<typeof createGateway>, "submit" | "get">;
  storage: Pick<StoragePort, "get">;
  /** 原稿を書く文章モデル。 */
  model: string;
  now?: () => Date;
}

/** 生成の仕事の冪等キー。1冊に1つ。 */
export const draftKey = (bookId: HarbourBookId) => `harbour:${bookId}:draft`;

const Drafting = z.object({ userId: UserId, id: HarbourBookId });

export function createHarbour({ db, ledger, generation, storage, model, now = () => new Date() }: HarbourOptions) {
  async function readText(outcome: Outcome) {
    if (!outcome.ok) return undefined;
    const bytes = await storage.get(outcome.artifact.key);
    return bytes && Buffer.from(bytes).toString("utf8");
  }

  /** 生成の結果を本に写す。本の状態と出来事を、同じトランザクションで確定する。 */
  async function finish(userId: UserId, id: HarbourBookId, outcome: Outcome) {
    const text = await readText(outcome);
    return db.transaction(async (tx) => {
      await tx.exec("set transaction isolation level read committed");
      const book = await bookFor(tx, userId, id, true);
      if (book?.state !== "drafting") return false;
      const at = now().toISOString();
      const draft = text === undefined ? undefined : readDraft(book, text);
      if (draft) {
        await tx.query(
          `update harbour_books set state = 'drafted', title = $3, body = $4, answer = $5, drafted_at = $6
           where user_id = $1 and id = $2`,
          [userId, id, draft.title, draft.body, draft.answer, at],
        );
      } else {
        await tx.query("update harbour_books set state = 'failed' where user_id = $1 and id = $2", [userId, id]);
      }
      const next = await bookFor(tx, userId, id);
      if (!next) throw new Error("本を読み直せませんでした。");
      await appendEvent(tx, userId, at, { type: "harbour.book_changed", book: next });
      return true;
    });
  }

  /** 原稿を作っている本を1冊進める。進めたら true。 */
  async function advance(userId: UserId, id: HarbourBookId): Promise<boolean> {
    const key = draftKey(id);
    const job = await generation.get(userId, key);
    if (job) return job.result ? finish(userId, id, job.result) : false;
    const book: HarbourBookView | undefined = await bookFor(db, userId, id);
    if (book?.state !== "drafting") return false;
    try {
      // 同じ本からは同じ依頼を作るので、ワーカーが重なっても仕事は1つにまとまる。
      await generation.submit(userId, key, draftRequest(book, model));
    } catch (error) {
      if (!(error instanceof GenerationError)) throw error;
      return finish(userId, id, { ok: false, code: error.code });
    }
    return true;
  }

  return {
    commands: harbourCommands({ ledger }),
    read: readHarbour,
    async workOne(): Promise<boolean> {
      const rows = z.array(Drafting).parse(
        await db.query(
          `select user_id as "userId", id from harbour_books where state = 'drafting'
             order by requested_at, user_id, id limit 50`,
        ),
      );
      for (const { userId, id } of rows) {
        if (await advance(userId, id)) return true;
      }
      return false;
    },
  };
}
