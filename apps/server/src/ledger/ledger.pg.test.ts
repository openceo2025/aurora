import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import { UserId } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import { createPgDb } from "../db/pg.ts";
import { createLedger } from "./index.ts";

const testUrl = process.env.AURORA_LEDGER_TEST_DATABASE_URL;

describe.skipIf(!testUrl)("複数の PostgreSQL 接続による台帳の競合", () => {
  it("先に入った予約が確定するまで次の予約を待たせ、確定後の残高で判定する", async () => {
    const url = new URL(testUrl ?? "");
    const schema = `aurora_ledger_test_${randomUUID().replaceAll("-", "")}`;
    const appName = schema;
    const admin = createPgDb(url.toString());
    const options = url.searchParams.get("options");
    url.searchParams.set("options", [options, `-csearch_path=${schema}`].filter(Boolean).join(" "));
    url.searchParams.set("application_name", appName);
    const db = createPgDb(url.toString(), { max: 2 });
    const userId = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
    const lockAcquired = Promise.withResolvers<void>();
    const finishFirst = Promise.withResolvers<void>();

    try {
      await admin.exec(`create schema ${schema}`);
      await db.exec(await readFile(new URL("../../migrations/0020_ledger.sql", import.meta.url), "utf8"));
      const ledger = createLedger({
        db: {
          ...db,
          // データベース側の既定値が異なっても、ロックを取った後の記録を読む。
          transaction: (fn) =>
            db.transaction(async (tx) => {
              await tx.exec("set transaction isolation level repeatable read");
              return fn(tx);
            }),
        },
        now: () => new Date("2026-11-18T00:00:00.000Z"),
        async appendWalletChanged(_tx, _userId, event) {
          if (event.reason === "reserve") {
            lockAcquired.resolve();
            await finishFirst.promise;
          }
        },
      });

      await ledger.changeEnergy(userId, "gift", { kind: "grant_gift", milliEnergy: 100, ref: "welcome" });
      const reserve = (key: string) =>
        ledger.changeEnergy(userId, key, { kind: "reserve", milliEnergy: 80, ref: "work" });
      const first = reserve("first");
      await Promise.race([lockAcquired.promise, first]);
      const results = Promise.allSettled([first, reserve("second")]);
      let waiting = false;
      try {
        for (let attempt = 0; attempt < 100; attempt++) {
          const [status] = await admin.query<{ waiting: boolean }>(
            `select exists (
              select from pg_locks l join pg_stat_activity a using (pid)
              where a.application_name = $1 and l.locktype = 'advisory' and l.classid = 3003 and not l.granted
            ) as waiting`,
            [appName],
          );
          waiting = status?.waiting === true;
          if (waiting) break;
          await setTimeout(20);
        }
      } finally {
        finishFirst.resolve();
        await results;
      }

      expect(waiting).toBe(true);
      expect(await results).toEqual([
        { status: "fulfilled", value: expect.objectContaining({ kind: "reserve", milliEnergy: -80 }) },
        { status: "rejected", reason: expect.objectContaining({ code: "not_enough_energy" }) },
      ]);
      expect(await ledger.getBalance(userId)).toEqual({ milliEnergy: 20, coins: 0 });
    } finally {
      await db.close();
      try {
        await admin.exec(`drop schema if exists ${schema} cascade`);
      } finally {
        await admin.close();
      }
    }
  });
});
