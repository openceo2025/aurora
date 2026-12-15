import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UserId } from "@aurora/contracts";
import { expect, it, vi } from "vitest";
import { createPgliteDb } from "../db/pglite.ts";
import { createLedger } from "../ledger/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createGateway } from "./index.ts";

it("提供元の結果を記録した後に子プロセスを強制終了し、新しいプロセスで1回だけ確定する", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "aurora-crash-"));
  const dataDir = path.join(root, "db");
  const child = fork(fileURLToPath(new URL("./crash.fixture.ts", import.meta.url)), [dataDir], {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  const exited = once(child, "exit");
  const ready = Promise.withResolvers<void>();
  const calls: string[] = [];
  child.on("message", (message) => {
    if (!message || typeof message !== "object") return;
    if ("kind" in message && typeof message.kind === "string") calls.push(message.kind);
    if ("error" in message) ready.reject(new Error(String(message.error)));
    if ("checkpoint" in message) ready.resolve();
  });
  // 子プロセスは Node と埋め込みのDBを起動してから進む。ほかの試験と並ぶと10秒を超えることがある（T-084）。
  // 全部の試験を並べると20秒を超えることもあった（T-104）ので、50秒まで待つ。
  const timeout = setTimeout(() => ready.reject(new Error("停止の前に保存段階へ進めませんでした。")), 50_000);
  try {
    await Promise.race([
      ready.promise,
      exited.then(() => {
        throw new Error("保存段階より先に試験のプロセスが終了しました。");
      }),
    ]);
    expect(calls).toEqual(["text"]);
    expect(child.kill("SIGKILL")).toBe(true);
    await exited;
    const db = await createPgliteDb({ dataDir });
    try {
      const now = () => new Date("2026-11-18T03:03:00.000Z");
      const ledger = createLedger({ db, now, async appendWalletChanged() {} });
      const onCall = vi.fn();
      const gateway = createGateway({
        db,
        now,
        ledger,
        ports: createFakePorts({ onCall }),
        quote: () => {
          throw new Error("再開時には見積もり直さない。");
        },
        async appendOutcome(tx, job) {
          await tx.query("insert into crash_outcomes values ($1)", [job.id]);
        },
      });
      const userId = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
      expect(await gateway.workOne()).toBe(true);
      expect((await gateway.get(userId, "crash"))?.status).toBe("done");
      expect(await gateway.workOne()).toBe(false);
      expect(onCall).not.toHaveBeenCalled();
      expect(await ledger.getBalance(userId)).toEqual({ coins: 0, milliEnergy: 9000 });
      expect(await db.query("select id from crash_outcomes")).toHaveLength(1);
    } finally {
      await db.close();
    }
  } finally {
    clearTimeout(timeout);
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await exited;
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);
