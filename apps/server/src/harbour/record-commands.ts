import { randomUUID } from "node:crypto";
import {
  HarbourFace,
  StaffWorkId,
  harbourCast,
  harbourFurniture,
  harbourPlots,
  harbourWelcomeCoins,
  type CommandResult,
  type HarbourFurnitureId,
  type HarbourImport,
  type HarbourPlotId,
} from "@aurora/contracts";
import { LedgerError } from "@aurora/core";
import { commandHandler, failure, type CommandContext } from "../commands/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { workViewFor } from "../staff/records.ts";
import { companiesFor, furnitureFor, readRecord, recordFor, releasedCount } from "./record.ts";

type Ledger = Pick<ReturnType<typeof createLedger>, "changeCoinsIn">;

/** 台帳の冪等キー。どれも利用者ごとに1つ。 */
export const welcomeKey = "harbour:welcome";
export const buildKey = (plot: HarbourPlotId) => `harbour:build:${plot}`;
export const furnitureKey = (item: HarbourFurnitureId) => `harbour:furniture:${item}`;
export const importKey = "harbour:import";

/** 取り込んだ作品の本文と資料のファイル。 */
export const importedBody = "本文.md";
export const importedNotes = "メモ.md";

const ok = (data?: Record<string, unknown>): CommandResult => ({ ok: true, ...(data ? { data } : {}) });
const wrongPhase: CommandResult = {
  ok: false,
  code: "not_accepted",
  message: "航海記録の進みが変わりました。開き直してください。",
};
const noCoins: CommandResult = {
  ok: false,
  code: "not_enough_coins",
  message: "コインが足りません。作品を街に出すと、お祝いのコインが届きます。",
};
const locked = (message: string): CommandResult => ({ ok: false, code: "locked", message });

/** 字数を、コードポイントで切る（データベースの char_length と同じ数え方）。 */
const cut = (text: string, limit: number) => Array.from(text).slice(0, limit).join("");

// どの命令も、命令の受付（dispatch）が開いた1つのトランザクションの中で、記録・台帳・出来事を変える。
// 受付は失敗の結果も確定するので、確かめる → コインを引く → 書く、の順にする（途中で断っても何も残らない）。
export function recordCommands({ ledger }: { ledger: Ledger }) {
  async function changed(context: CommandContext) {
    const record = await readRecord(context.tx, context.userId);
    if (!record) throw new Error("航海記録を読み直せませんでした。");
    await context.emit({ type: "harbour.record_changed", record });
  }

  /** 記録の行を変え（set を省けば時刻だけ）、出来事を足す。値は $3 から。 */
  async function update(context: CommandContext, set?: string, values: unknown[] = []) {
    await context.tx.query(`update harbour_records set ${set ? set + ", " : ""}updated_at = $2 where user_id = $1`, [
      context.userId,
      context.at,
      ...values,
    ]);
    await changed(context);
  }

  /** コインを引く。足りなければ false（台帳は何も変えない）。 */
  async function spend(context: CommandContext, key: string, coins: number) {
    try {
      await ledger.changeCoinsIn(context.tx, context.userId, context.at, key, {
        kind: "spend",
        ref: key,
        coins: -coins,
      });
      return true;
    } catch (error) {
      if (error instanceof LedgerError && error.code === "not_enough_coins") return false;
      throw error;
    }
  }

  /** 会社を開いた記録。まだなら undefined。 */
  async function opened(context: CommandContext) {
    const record = await recordFor(context.tx, context.userId, true);
    return record?.phase === "harbour" ? record : undefined;
  }

  async function addCompany(
    context: CommandContext,
    company: {
      id: string;
      name: string;
      agent: string;
      face: string;
      tone: string;
      preference?: string;
      greeting?: string;
    },
  ) {
    await context.tx.query(
      `insert into harbour_companies
         (user_id, id, name, agent, face, tone, preference, greeting, created_at, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
      [
        context.userId,
        company.id,
        company.name,
        company.agent,
        company.face,
        company.tone,
        company.preference ?? "",
        company.greeting || null,
        context.at,
      ],
    );
  }

  /** 端末の記録の作品を、社員の作品とファイルにする。並びを残すため、あとの作品ほど新しい時刻にする。 */
  async function importWorks(context: CommandContext, works: HarbourImport["works"]) {
    const { tx, userId, at } = context;
    const ids: StaffWorkId[] = [];
    for (const [index, work] of works.entries()) {
      const id = StaffWorkId.parse(randomUUID());
      const time = new Date(Date.parse(at) - (works.length - 1 - index)).toISOString();
      await tx.query(
        `insert into staff_works (user_id, id, company_id, title, released_at, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $6)`,
        [userId, id, work.companyId, cut(work.title, 40), work.released ? time : null, time],
      );
      const versions = [...work.versions, { title: work.title, body: work.body }];
      for (const [position, version] of versions.entries()) {
        await tx.query(
          `insert into staff_files (user_id, work_id, path, version, content, run_id, created_at)
           values ($1, $2, $3, $4, $5, null, $6)`,
          [userId, id, importedBody, position + 1, `# ${version.title}\n\n${version.body}`, time],
        );
      }
      if (work.notes) {
        await tx.query(
          `insert into staff_files (user_id, work_id, path, version, content, run_id, created_at)
           values ($1, $2, $3, 1, $4, null, $5)`,
          [userId, id, importedNotes, work.notes, time],
        );
      }
      ids.push(id);
    }
    return ids;
  }

  return {
    "harbour.begin": commandHandler("harbour.begin", async (command, context) => {
      const prior = await recordFor(context.tx, context.userId, true);
      // 同じ名前での再送（読み込み直しのあとなど）は、1回として扱う。
      if (prior) return prior.phase === "arrival" && prior.player === command.player ? ok() : wrongPhase;
      await context.tx.query(
        `insert into harbour_records (user_id, player, phase, welcome, source, created_at, updated_at)
         values ($1, $2, 'arrival', false, 'new', $3, $3)`,
        [context.userId, command.player, context.at],
      );
      await changed(context);
      return ok();
    }),

    "harbour.listen": commandHandler("harbour.listen", async (_command, context) => {
      const record = await recordFor(context.tx, context.userId, true);
      if (record?.phase === "partners") return ok();
      if (record?.phase !== "arrival") return wrongPhase;
      await update(context, "phase = 'partners'");
      return ok();
    }),

    "harbour.choose": commandHandler("harbour.choose", async (command, context) => {
      const record = await recordFor(context.tx, context.userId, true);
      if (record?.phase === "founding" && record.partner === command.partner) return ok();
      if (record?.phase !== "partners") return wrongPhase;
      await update(context, "phase = 'founding', partner = $3", [command.partner]);
      return ok();
    }),

    "harbour.reconsider": commandHandler("harbour.reconsider", async (_command, context) => {
      const record = await recordFor(context.tx, context.userId, true);
      if (record?.phase === "partners") return ok();
      if (record?.phase !== "founding") return wrongPhase;
      await update(context, "phase = 'partners', partner = null");
      return ok();
    }),

    "harbour.found": commandHandler("harbour.found", async (command, context) => {
      const { tx, userId, at } = context;
      const record = await recordFor(tx, userId, true);
      if (record?.phase === "harbour") {
        const [first] = await companiesFor(tx, userId);
        return first?.id === "studio" && first.name === command.name ? ok() : wrongPhase;
      }
      if (record?.phase !== "founding" || !record.partner) return wrongPhase;
      const person = harbourCast[record.partner];
      await addCompany(context, {
        id: "studio",
        name: command.name,
        agent: person.name,
        face: record.partner,
        tone: person.tone,
      });
      await ledger.changeCoinsIn(tx, userId, at, welcomeKey, {
        kind: "milestone",
        ref: welcomeKey,
        coins: harbourWelcomeCoins,
      });
      await update(context, "phase = 'harbour', partner = null, welcome = true");
      return ok({ coins: harbourWelcomeCoins });
    }),

    "harbour.rename": commandHandler("harbour.rename", async (command, context) => {
      const record = await opened(context);
      if (!record) return wrongPhase;
      if (record.player !== command.player) await update(context, "player = $3", [command.player]);
      return ok();
    }),

    "harbour.greeted": commandHandler("harbour.greeted", async (_command, context) => {
      const record = await opened(context);
      if (!record) return wrongPhase;
      if (record.welcome) await update(context, "welcome = false");
      return ok();
    }),

    "harbour.build": commandHandler("harbour.build", async (command, context) => {
      if (!(await opened(context))) return wrongPhase;
      const companies = await companiesFor(context.tx, context.userId);
      // 建てた空地への再送は、何もしない。
      if (companies.some(({ id }) => id === command.plot)) return ok({ companyId: command.plot });
      const plot = harbourPlots[command.plot];
      if ((await releasedCount(context.tx, context.userId)) < plot.released) {
        return locked(`作品を ${plot.released} つ街に出すと、この空地を使えます。`);
      }
      if (!(await spend(context, buildKey(command.plot), plot.cost))) return noCoins;
      // 社員の顔は空地の顔。もう使われていれば、空いている顔（端末の港と同じ）。
      const used = new Set(companies.map(({ face }) => face));
      const face = used.has(plot.face) ? (HarbourFace.options.find((id) => !used.has(id)) ?? plot.face) : plot.face;
      const person = harbourCast[face];
      await addCompany(context, { id: command.plot, name: command.name, agent: person.name, face, tone: person.tone });
      await update(context);
      return ok({ companyId: command.plot });
    }),

    "harbour.place": commandHandler("harbour.place", async (command, context) => {
      if (!(await opened(context))) return wrongPhase;
      if ((await furnitureFor(context.tx, context.userId)).includes(command.item)) return ok();
      const rule = harbourFurniture[command.item];
      const companies = (await companiesFor(context.tx, context.userId)).length;
      if ((await releasedCount(context.tx, context.userId)) < rule.released || companies < rule.companies) {
        return locked(
          command.item === "archive"
            ? "街に出した作品と二社目が必要です。"
            : "最初の作品を街に出すと望遠鏡を置けます。",
        );
      }
      if (!(await spend(context, furnitureKey(command.item), rule.cost))) return noCoins;
      await context.tx.query("insert into harbour_furniture (user_id, item, placed_at) values ($1, $2, $3)", [
        context.userId,
        command.item,
        context.at,
      ]);
      await update(context);
      return ok();
    }),

    "harbour.customize": commandHandler("harbour.customize", async (command, context) => {
      if (!(await opened(context))) return wrongPhase;
      const [company] = await context.tx.query(
        "select id from harbour_companies where user_id = $1 and id = $2 for update",
        [context.userId, command.companyId],
      );
      if (!company) return failure("not_found");
      // 立ち絵は、省けばそのまま、null なら外す。新しい絵なら版を進める。
      const portrait =
        command.portrait === undefined
          ? ""
          : command.portrait === null
            ? ", portrait = null"
            : ", portrait = $9, portrait_version = portrait_version + 1";
      await context.tx.query(
        `update harbour_companies
         set agent = $3, face = $4, tone = $5, preference = $6, greeting = $7, updated_at = $8${portrait}
         where user_id = $1 and id = $2`,
        [
          context.userId,
          command.companyId,
          command.agent,
          command.face,
          command.tone,
          command.preference,
          command.greeting || null,
          context.at,
          ...(typeof command.portrait === "string" ? [command.portrait] : []),
        ],
      );
      await update(context);
      return ok();
    }),

    "harbour.import": commandHandler("harbour.import", async (command, context) => {
      const { tx, userId, at } = context;
      if (await recordFor(tx, userId, true)) return wrongPhase;
      const record = command.record;
      await tx.query(
        `insert into harbour_records (user_id, player, phase, partner, welcome, source, created_at, updated_at)
         values ($1, $2, $3, $4, $5, 'device', $6, $6)`,
        [userId, record.player, record.phase, record.phase === "founding" ? record.partner : null, record.welcome, at],
      );
      for (const company of record.companies) await addCompany(context, company);
      for (const item of record.furniture) {
        await tx.query("insert into harbour_furniture (user_id, item, placed_at) values ($1, $2, $3)", [
          userId,
          item,
          at,
        ]);
      }
      // 端末の記録の残高（支度金とお祝いを含む）。コインは換金できない（01の6の2）。
      if (record.coins > 0) {
        await ledger.changeCoinsIn(tx, userId, at, importKey, { kind: "adjust", ref: importKey, coins: record.coins });
      }
      const works = await importWorks(context, record.works);
      await changed(context);
      for (const id of works)
        await context.emit({ type: "staff.work_changed", work: await workViewFor(tx, userId, id) });
      return ok({ works: works.length });
    }),
  };
}
