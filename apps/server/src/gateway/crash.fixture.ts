import { fileURLToPath } from "node:url";
import { UserId } from "@aurora/contracts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { createLedger } from "../ledger/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createGateway } from "./index.ts";

async function run() {
  const dataDir = process.argv[2];
  if (!dataDir || !process.send) throw new Error("停止試験の子プロセスが正しくありません。");
  const db = await createPgliteDb({ dataDir });
  const now = () => new Date("2026-11-18T03:00:00.000Z");
  const userId = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    await db.exec("create table crash_outcomes (id uuid primary key)");
    const ledger = createLedger({ db, now, async appendWalletChanged() {} });
    await ledger.changeEnergy(userId, "gift", { kind: "grant_gift", ref: "welcome", milliEnergy: 10_000 });
    const ports = createFakePorts({ costMicroUsd: 10, onCall: (kind) => process.send?.({ kind }) });
    ports.storage.put = async () => {
      process.send?.({ checkpoint: "before-storage" });
      await new Promise<void>(() => setInterval(() => {}, 1000));
      throw new Error("停止試験が中断されませんでした。");
    };
    const gateway = createGateway({
      db,
      now,
      ports,
      ledger,
      quote: () => ({
        estimateMicroUsd: 300,
        reserveMilliEnergy: 3_000,
        userCapMicroUsd: 10_000,
        globalCapMicroUsd: 10_000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
      async appendOutcome() {},
    });
    await gateway.submit(userId, "crash", {
      kind: "text",
      route: "house",
      request: { model: "fake", system: "", messages: [{ role: "user", content: "試験" }], maxOutputTokens: 10 },
    });
    await gateway.workOne();
  } finally {
    await db.close();
  }
}

run().catch((error: unknown) => {
  process.send?.({ error: error instanceof Error ? error.message : "停止試験が失敗しました。" });
  process.exitCode = 1;
});
