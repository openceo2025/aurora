import type { HarbourBookId } from "@aurora/contracts";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { bookFor } from "./records.ts";

type Ledger = Pick<ReturnType<typeof createLedger>, "changeCoinsIn">;

/** 刊行祝い。港の画面（game.ts の shelve）と同じ額。決めるのはサーバー。 */
export const shelveReward = 120;

export const shelveKey = (bookId: HarbourBookId) => `harbour:${bookId}:shelve`;

async function changed(context: CommandContext, bookId: HarbourBookId) {
  const book = await bookFor(context.tx, context.userId, bookId);
  if (!book) throw new Error("本を読み直せませんでした。");
  await context.emit({ type: "harbour.book_changed", book });
}

// どの命令も、命令の受付（dispatch）が開いた1つのトランザクションの中で、状態・台帳・出来事を変える。
export function harbourCommands({ ledger }: { ledger: Ledger }) {
  return {
    "harbour.commission": commandHandler("harbour.commission", async (command, context) => {
      // 会社の設立はまだ端末の記録にある。サーバーにある会社は、最初の制作室だけ。
      if (command.companyId !== "studio") return failure("not_found");
      const prior = await bookFor(context.tx, context.userId, command.bookId, true);
      if (prior) {
        // 命令の番号を替えた再送（再読み込みのあとなど）は、同じ本を返して何も足さない。
        const same =
          prior.companyId === command.companyId && prior.format === command.format && prior.brief === command.brief;
        return same ? { ok: true, data: { bookId: prior.id } } : failure("invalid");
      }
      await context.tx.query(
        `insert into harbour_books (user_id, id, company_id, format, brief, state, requested_at)
         values ($1, $2, $3, $4, $5, 'drafting', $6)`,
        [context.userId, command.bookId, command.companyId, command.format, command.brief, context.at],
      );
      await changed(context, command.bookId);
      return { ok: true, data: { bookId: command.bookId } };
    }),

    "harbour.edit": commandHandler("harbour.edit", async (command, context) => {
      const book = await bookFor(context.tx, context.userId, command.bookId, true);
      if (!book) return failure("not_found");
      if (book.state === "drafting") return { ok: false, code: "busy", message: "原稿ができるまで待ってください。" };
      if (book.state !== "drafted") {
        return { ok: false, code: "locked", message: "この本はいま直せません。" };
      }
      if (book.title === command.title && book.body === command.body && book.answer === command.answer) {
        return { ok: true, data: { bookId: book.id } };
      }
      await context.tx.query(
        "update harbour_books set title = $3, body = $4, answer = $5 where user_id = $1 and id = $2",
        [context.userId, book.id, command.title, command.body, command.answer],
      );
      await changed(context, book.id);
      return { ok: true, data: { bookId: book.id } };
    }),

    "harbour.shelve": commandHandler("harbour.shelve", async (command, context) => {
      const book = await bookFor(context.tx, context.userId, command.bookId, true);
      if (!book) return failure("not_found");
      // 刊行済みの本への再送は、何も足さない（刊行祝いも1回だけ）。
      if (book.state === "shelved") return { ok: true, data: { bookId: book.id } };
      if (book.state === "drafting") return { ok: false, code: "busy", message: "原稿ができるまで待ってください。" };
      if (book.state !== "drafted") return { ok: false, code: "locked", message: "この本は書店に並べられません。" };
      if (book.format === "謎解き" && !book.answer) {
        return { ok: false, code: "locked", message: "編集机で問題と答えを用意してください。" };
      }
      await context.tx.query(
        "update harbour_books set state = 'shelved', shelved_at = $3 where user_id = $1 and id = $2",
        [context.userId, book.id, context.at],
      );
      await ledger.changeCoinsIn(context.tx, context.userId, context.at, shelveKey(book.id), {
        kind: "milestone",
        ref: `harbour:${book.id}`,
        coins: shelveReward,
      });
      await changed(context, book.id);
      return { ok: true, data: { bookId: book.id, coins: shelveReward } };
    }),
  };
}
