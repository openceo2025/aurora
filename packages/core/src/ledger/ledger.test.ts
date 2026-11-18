import { UserId } from "@aurora/contracts";
import { describe, expect, it } from "vitest";
import {
  coinBalance,
  japanDay,
  japanDayBounds,
  priceFromCost,
  projectEnergy,
  type EnergyDraft,
  type LedgerEnergyEntry,
} from "./index.ts";

const userId = UserId.parse("00000000-0000-4000-8000-000000000001");
const start = "2026-11-18T00:00:00.000Z";
const early = "2026-11-18T01:00:00.000Z";
const late = "2026-11-18T02:00:00.000Z";

function journal() {
  const records: LedgerEnergyEntry[] = [];
  const add = (draft: EnergyDraft, at = start) => {
    const id = String(records.length + 1);
    records.push({ ...draft, id, userId, at, ref: id, idempotencyKey: id });
    return id;
  };
  return { records, add, state: () => projectEnergy(records) };
}

describe("エネルギーの計算", () => {
  it("期限の近い付与から予約し、確定は遠い期限の割り当てから戻す", () => {
    const { add, state } = journal();
    const lateId = add({ kind: "grant_plan", milliEnergy: 50, expiresAt: late });
    const earlyId = add({ kind: "grant_topup", milliEnergy: 30, expiresAt: early });
    const held = add(state().reserve(50, start));
    add(state().settle(held, 20, 1234));
    expect(state().balance(start)).toBe(60);
    expect(state().balance(early)).toBe(50);
    expect(state().expire(early)).toEqual([{ kind: "expire", milliEnergy: -10, relatedId: earlyId }]);
    expect(state().expire(late)).toEqual([
      { kind: "expire", milliEnergy: -50, relatedId: lateId },
      { kind: "expire", milliEnergy: -10, relatedId: earlyId },
    ]);
  });

  it("残高を超える予約と予約を超える実費を断り、取消で全額戻す", () => {
    const { add, state } = journal();
    add({ kind: "grant_gift", milliEnergy: 80 });
    expect(() => state().reserve(81, start)).toThrow(expect.objectContaining({ code: "not_enough_energy" }));
    const reservation = add(state().reserve(80, start));
    expect(state().balance(start)).toBe(0);
    expect(() => state().settle(reservation, 81, 0)).toThrow(expect.objectContaining({ code: "exceeds_reservation" }));
    add(state().release(reservation));
    expect(state().balance(start)).toBe(80);
    expect(() => state().release(reservation)).toThrow(expect.objectContaining({ code: "already_closed" }));
  });

  it("期限後に戻した予約額は元の付与と一緒に失効する", () => {
    const { add, state } = journal();
    const grant = add({ kind: "grant_topup", milliEnergy: 80, expiresAt: early });
    const reservation = add(state().reserve(30, start));
    for (const row of state().expire(early)) add(row, early);
    expect(state().balance(early)).toBe(0);
    add(state().release(reservation), late);
    expect(state().balance(late)).toBe(0);
    expect(state().expire(late)).toEqual([{ kind: "expire", milliEnergy: -30, relatedId: grant }]);
  });

  it("固定した種で多数の操作を当てても残高が負にならず、記録の合計と一致する", () => {
    const { add, records, state } = journal();
    let seed = 0x721408d1;
    const draw = (max: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % max;
    };
    const open = new Map<string, number>();

    for (let step = 0; step < 350; step++) {
      const time = Date.parse(start) + step * 60_000;
      const at = new Date(time).toISOString();
      const before = state();
      switch (draw(7)) {
        case 0:
          add({ kind: "grant_plan", milliEnergy: draw(90) + 1, expiresAt: new Date(time + 600_000).toISOString() }, at);
          break;
        case 1:
        case 2:
        case 3: {
          const amount = draw(120);
          if (amount > before.balance(at)) {
            expect(() => before.reserve(amount, at)).toThrow(expect.objectContaining({ code: "not_enough_energy" }));
          } else {
            open.set(add(before.reserve(amount, at), at), amount);
          }
          break;
        }
        case 4:
        case 5: {
          const held = open.entries().next();
          if (!held.done) {
            const [id, amount] = held.value;
            add(draw(2) === 0 ? before.release(id) : before.settle(id, draw(amount + 1), 123), at);
            open.delete(id);
          }
          break;
        }
        case 6:
          add(before.dailyGrant({ dailyMilliEnergy: 25, capMilliEnergy: 125 }), at);
          break;
      }
      for (const row of state().expire(at)) add(row, at);
      const balance = state().balance(at);
      expect(balance).toBeGreaterThanOrEqual(0);
      expect(balance).toBe(records.reduce((sum, row) => sum + row.milliEnergy, 0));
    }
  });
});

describe("台帳の整数計算と日付", () => {
  it("原価と為替と倍率から整数 E に切り上げ、安全な範囲を超える結果を拒む", () => {
    const pricing = { milliYenPerUsd: 160_000, markupPermille: 2_500 };
    expect(priceFromCost(0, pricing)).toBe(0);
    expect(priceFromCost(1, pricing)).toBe(1_000);
    expect(priceFromCost(2_500, pricing)).toBe(1_000);
    expect(priceFromCost(2_501, pricing)).toBe(2_000);
    expect(priceFromCost(1_000_000, pricing)).toBe(400_000);
    expect(() => priceFromCost(-1, pricing)).toThrow();
    expect(() => priceFromCost(Number.MAX_SAFE_INTEGER, { ...pricing, milliYenPerUsd: 900_000 })).toThrow(RangeError);
  });

  it("コインの入りと出を足し、負の残高とオーバーフローを断る", () => {
    expect(coinBalance([{ coins: 80 }, { coins: -55 }], 10)).toBe(35);
    expect(() => coinBalance([{ coins: 80 }], -81)).toThrow(expect.objectContaining({ code: "not_enough_coins" }));
    expect(() => coinBalance([{ coins: Number.MAX_SAFE_INTEGER }], 1)).toThrow(RangeError);
  });

  it("日本時間の0時で日を切り替える", () => {
    expect(japanDay("2026-11-18T14:59:59.999Z")).toBe("2026-11-18");
    expect(japanDay("2026-11-18T15:00:00.000Z")).toBe("2026-11-19");
    expect(japanDayBounds("2026-11-18T15:00:00.000Z")).toEqual({
      start: "2026-11-18T15:00:00.000Z",
      end: "2026-11-19T15:00:00.000Z",
    });
  });
});
