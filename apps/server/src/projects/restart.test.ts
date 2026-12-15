import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import { createPgliteDb } from "../db/pglite.ts";
import { createDiskStorage } from "../providers/storage.ts";
import { author, recipePorts, setupProject } from "./test.fixture.ts";

it("絵の保存後に子プロセスが落ちても、作品と支払いが1つのまま再開できる", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "aurora-project-restart-"));
  const child = fork(fileURLToPath(new URL("./restart.fixture.ts", import.meta.url)), [root], {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  const exited = once(child, "exit");
  const saved = Promise.withResolvers<void>();
  // 子プロセスは Node と埋め込みのDBを起動してから進む。ほかの試験と並ぶと12秒を超えることがある（T-084）。
  // 全部の試験を並べると20秒を超えることもあった（T-104）ので、50秒まで待つ。
  const timer = setTimeout(() => saved.reject(new Error("作品を保存するところまで届きませんでした。")), 50_000);
  child.on("message", (message) => {
    if (message === "image-saved") saved.resolve();
    else if (message && typeof message === "object" && "error" in message)
      saved.reject(new Error(String(message.error)));
  });

  try {
    await Promise.race([
      saved.promise,
      exited.then(() => {
        throw new Error("停止位置より先に子プロセスが終了しました。");
      }),
    ]);
    expect(child.kill("SIGKILL")).toBe(true);
    await exited;
    const db = await createPgliteDb({ dataDir: path.join(root, "db") });
    try {
      const ports = recipePorts();
      ports.storage = createDiskStorage(path.join(root, "parts"));
      const generate = vi.spyOn(ports.image, "generate");
      const { app, projects, ledger } = await setupProject(db, () => new Date("2026-11-18T05:03:00.000Z"), {
        ports,
        prepareWallet: false,
      });
      try {
        for (let step = 0; step < 50; step++) {
          if (!(await projects.workOne())) break;
        }
        expect(generate).not.toHaveBeenCalled();
        expect(await db.query("select state from projects")).toEqual([{ state: "completed" }]);
        expect(await db.query("select id from works")).toHaveLength(1);
        expect(
          await db.query("select id from events where envelope -> 'event' ->> 'type' = 'work.completed'"),
        ).toHaveLength(1);
        expect(
          await db.query("select id from energy_ledger where kind = 'settle' and ref like 'project:%'"),
        ).toHaveLength(1);
        expect(await ledger.getBalance(author)).toEqual({ coins: 0, milliEnergy: 7000 });
      } finally {
        await app.close();
      }
    } finally {
      await db.close();
    }
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await exited;
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);
