import { fileURLToPath } from "node:url";
import { UserId } from "@aurora/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadMigrations, runMigrations, type Migration } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { createLedger } from "./index.ts";

const alice = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
const bob = UserId.parse("bbbbbbbb-0000-4000-8000-000000000002");
const start = "2026-11-18T00:00:00.000Z";

describe("台帳のトランザクション", () => {
  let db: Db;
  let migrations: Migration[];
  let current: string;
  let eventFailure: boolean;
  let ledger: ReturnType<typeof createLedger>;

  beforeAll(async () => {
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
  });

  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
    await db.exec("create table wallet_event_test (user_id uuid, event jsonb)");
    current = start;
    eventFailure = false;
    ledger = createLedger({
      db,
      now: () => new Date(current),
      async appendWalletChanged(tx, userId, event) {
        await tx.query("insert into wallet_event_test values ($1, $2)", [userId, JSON.stringify(event)]);
        if (eventFailure) throw new Error("出来事の保存に失敗しました。");
      },
    });
  });

  afterAll(async () => {
    await db.close();
  });

  const gift = (amount: number) =>
    ledger.changeEnergy(alice, "gift", { kind: "grant_gift", milliEnergy: amount, ref: "welcome" });
  const reserve = (key: string, milliEnergy: number) =>
    ledger.changeEnergy(alice, key, { kind: "reserve", ref: "project:p1", milliEnergy });

  it("冪等キーの再送は元の記録を返し、内容の違う再送と二重の初回付与は断る", async () => {
    const first = await gift(80);
    expect(await gift(80)).toStrictEqual(first);
    await expect(gift(70)).rejects.toMatchObject({ code: "idempotency_conflict" });
    await expect(
      ledger.changeEnergy(alice, "other-gift", { kind: "grant_gift", milliEnergy: 80, ref: "welcome" }),
    ).rejects.toMatchObject({ code: "gift_already_granted" });
    expect(await db.query("select kind from energy_ledger")).toEqual([{ kind: "grant_gift" }]);
    expect(await db.query("select event from wallet_event_test")).toEqual([
      { event: { type: "wallet.changed", milliEnergy: 80, coins: 0, reason: "grant_gift" } },
    ]);
  });

  it("複数の予約が競合しても、同じ利用者の残高を超えない", async () => {
    await gift(100);
    const upperCaseAlice = UserId.parse(alice.toUpperCase());
    const input = { kind: "reserve", ref: "project:p1", milliEnergy: 80 } as const;
    const results = await Promise.allSettled([
      ledger.changeEnergy(alice, "reserve-a", input),
      ledger.changeEnergy(upperCaseAlice, "reserve-b", input),
    ]);
    expect(results.filter(({ status }) => status === "fulfilled")).toHaveLength(1);
    expect(results.filter(({ status }) => status === "rejected")).toEqual([
      { status: "rejected", reason: expect.objectContaining({ code: "not_enough_energy" }) },
    ]);
    expect(await ledger.getBalance(alice)).toEqual({ milliEnergy: 20, coins: 0 });
  });

  it("確定で差額を、取消で全額を戻し、他人の予約と二重の終了を断る", async () => {
    await gift(100);
    const held = await reserve("hold", 80);
    await expect(
      ledger.changeEnergy(bob, "release", { kind: "release", reservationId: held.id }),
    ).rejects.toMatchObject({ code: "reservation_not_found" });
    const settlement = { kind: "settle", reservationId: held.id, actualMilliEnergy: 30, costMicroUsd: 123 } as const;
    const settled = await ledger.changeEnergy(alice, "settle", settlement);
    expect(settled).toMatchObject({ milliEnergy: 50, costMicroUsd: 123, ref: held.ref });
    expect(await ledger.changeEnergy(alice, "settle", settlement)).toStrictEqual(settled);
    await expect(
      ledger.changeEnergy(alice, "release", { kind: "release", reservationId: held.id }),
    ).rejects.toMatchObject({
      code: "already_closed",
    });
    const other = await reserve("hold-other", 50);
    await ledger.changeEnergy(alice, "release-other", { kind: "release", reservationId: other.id });
    expect(await ledger.getBalance(alice)).toEqual({ milliEnergy: 70, coins: 0 });
    expect(await db.query("select sum(milli_energy)::int8 as total from energy_ledger")).toEqual([{ total: 70 }]);
  });

  it("期限ちょうどで未使用分を失効させ、期限後の取消も元の期限を引き継ぐ", async () => {
    await ledger.changeEnergy(alice, "topup", {
      kind: "grant_topup",
      ref: "payment:p1",
      milliEnergy: 60,
      expiresAt: "2026-11-18T03:00:00.000Z",
    });
    const held = await reserve("hold", 30);
    current = "2026-11-18T03:00:00.000Z";
    expect(await ledger.getBalance(alice)).toEqual({ milliEnergy: 0, coins: 0 });
    expect(await ledger.expireEnergy(alice)).toMatchObject([{ kind: "expire", milliEnergy: -30 }]);
    expect(await ledger.expireEnergy(alice)).toEqual([]);
    const released = await ledger.changeEnergy(alice, "release", { kind: "release", reservationId: held.id });
    expect(released.milliEnergy).toBe(30);
    expect(await ledger.getBalance(alice)).toEqual({ milliEnergy: 0, coins: 0 });
    expect(await db.query("select kind, milli_energy from energy_ledger order by position")).toEqual([
      { kind: "grant_topup", milli_energy: 60 },
      { kind: "reserve", milli_energy: -30 },
      { kind: "expire", milli_energy: -30 },
      { kind: "release", milli_energy: 30 },
      { kind: "expire", milli_energy: -30 },
    ]);
  });

  it("無料分は日本時間に1日1件で、初回の贈り物と分け、仮押さえの戻しで上限を超えない", async () => {
    const free = { dailyMilliEnergy: 10, capMilliEnergy: 25 };
    const daily = () => ledger.grantDailyEnergy(alice, free);
    await gift(60);
    current = "2026-11-18T14:59:59.999Z";
    const first = await daily();
    expect(first.milliEnergy).toBe(10);
    expect(await daily()).toStrictEqual(first);
    current = "2026-11-18T15:00:00.000Z";
    expect((await daily()).milliEnergy).toBe(10);
    current = "2026-11-19T15:00:00.000Z";
    const held = await reserve("hold", 80);
    expect((await daily()).milliEnergy).toBe(5);
    await ledger.changeEnergy(alice, "release", { kind: "release", reservationId: held.id });
    expect(await ledger.getBalance(alice)).toEqual({ milliEnergy: 85, coins: 0 });
    current = "2026-11-20T15:00:00.000Z";
    const atCap = await daily();
    expect(atCap.milliEnergy).toBe(0);
    const spent = await reserve("spend", 85);
    await ledger.changeEnergy(alice, "settle", {
      kind: "settle",
      reservationId: spent.id,
      actualMilliEnergy: 85,
      costMicroUsd: 10,
    });
    expect(await daily()).toStrictEqual(atCap);
    current = "2026-11-21T15:00:00.000Z";
    expect((await daily()).milliEnergy).toBe(10);
  });

  it("買い足しの180日超過、過去の期限、負や小数の予約、システム用キーを断る", async () => {
    const base = { kind: "grant_topup", ref: "payment:p1", milliEnergy: 50 } as const;
    const limit = Date.parse(start) + 180 * 86_400_000;
    await expect(
      ledger.changeEnergy(alice, "beyond", { ...base, expiresAt: new Date(limit + 1).toISOString() }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(ledger.changeEnergy(alice, "old", { ...base, expiresAt: start })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(reserve("negative", -1)).rejects.toThrow();
    await expect(reserve("fractional", 0.5)).rejects.toThrow();
    await expect(reserve("system:daily:2026-11-18", 0)).rejects.toThrow();
    expect(await db.query("select id from energy_ledger")).toEqual([]);
    expect(
      (await ledger.changeEnergy(alice, "exactly", { ...base, expiresAt: new Date(limit).toISOString() })).milliEnergy,
    ).toBe(50);
  });

  it("コインを二重に記録せず、負の残高・逆向きの取引・別内容の再送を拒む", async () => {
    const reward = { kind: "market_sale", coins: 80, ref: "market:release" } as const;
    const earned = await ledger.changeCoins(alice, "reward", reward);
    expect(await ledger.changeCoins(alice, "reward", reward)).toStrictEqual(earned);
    await expect(ledger.changeCoins(alice, "reward", { ...reward, coins: 81 })).rejects.toMatchObject({
      code: "idempotency_conflict",
    });
    await expect(ledger.changeCoins(alice, "reverse", { ...reward, coins: -10 })).rejects.toThrow();
    await expect(
      ledger.changeCoins(alice, "overspend", { kind: "spend", coins: -81, ref: "shop:x" }),
    ).rejects.toMatchObject({ code: "not_enough_coins" });
    await ledger.changeCoins(alice, "spend", { kind: "spend", coins: -80, ref: "shop:x" });
    expect(await ledger.getBalance(alice)).toEqual({ milliEnergy: 0, coins: 0 });
    expect(await db.query("select coins from coin_ledger order by position")).toEqual([{ coins: 80 }, { coins: -80 }]);
  });

  it("出来事の追記に失敗すると両方取り消し、同じキーで安全にやり直せる", async () => {
    eventFailure = true;
    await expect(gift(80)).rejects.toThrow("出来事の保存に失敗しました。");
    expect(await db.query("select id from energy_ledger")).toEqual([]);
    expect(await db.query("select event from wallet_event_test")).toEqual([]);
    eventFailure = false;
    await gift(80);
    expect(await db.query("select id from energy_ledger")).toHaveLength(1);
    expect(await db.query("select event from wallet_event_test")).toHaveLength(1);
  });

  it("台帳の直接更新・削除・切り詰めと冪等キーの重複をDBが拒む", async () => {
    await gift(80);
    await ledger.changeCoins(alice, "reward", { kind: "market_sale", coins: 80, ref: "market:release" });
    for (const [table, field] of [
      ["energy_ledger", "milli_energy"],
      ["coin_ledger", "coins"],
    ]) {
      for (const sql of [`update ${table} set ${field} = 0`, `delete from ${table}`, `truncate ${table}`]) {
        await expect(db.exec(sql)).rejects.toThrow("台帳の記録は追記だけです。");
      }
    }
    await expect(
      db.query(
        `insert into coin_ledger (id, user_id, kind, coins, ref, idempotency_key, request, at)
        values (gen_random_uuid(), $1, 'market_sale', 80, 'market:release', 'reward', '', $2)`,
        [alice, start],
      ),
    ).rejects.toMatchObject({ code: "23505" });
  });

  it("確定した原価を、日本時間の当日だけ利用者別・全体で合計する", async () => {
    const spend = async (id: UserId, key: string, costMicroUsd: number) => {
      const held = await ledger.changeEnergy(id, key, { kind: "reserve", ref: "free-talk", milliEnergy: 0 });
      return ledger.changeEnergy(id, key + ":done", {
        kind: "settle",
        reservationId: held.id,
        actualMilliEnergy: 0,
        costMicroUsd,
      });
    };
    current = "2026-11-18T14:59:59.999Z";
    await spend(alice, "previous-day", 1000);
    current = "2026-11-18T15:00:00.000Z";
    await spend(alice, "today", 40);
    await spend(bob, "today", 55);
    await ledger.changeEnergy(alice, "open", { kind: "reserve", ref: "free-talk", milliEnergy: 0 });
    const settings = { at: current, estimatedMicroUsd: 10, userCapMicroUsd: 50, globalCapMicroUsd: 105 };
    expect(await ledger.checkDailyCost(alice, settings)).toEqual({
      userSpentMicroUsd: 40,
      globalSpentMicroUsd: 95,
      userAllowed: true,
      globalAllowed: true,
    });
    expect(await ledger.checkDailyCost(alice, { ...settings, estimatedMicroUsd: 11 })).toMatchObject({
      userAllowed: false,
      globalAllowed: false,
    });
    expect(await ledger.checkDailyCost(bob, { ...settings, globalCapMicroUsd: 110 })).toMatchObject({
      userSpentMicroUsd: 55,
      userAllowed: false,
      globalAllowed: true,
    });
  });
});
