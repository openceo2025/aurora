import { z } from "zod";
import { loadConfig } from "../config.ts";
import { openDb } from "../db/open.ts";
import { inviteDigest, randomToken } from "./cookies.ts";

const count = z
  .string()
  .regex(/^\d{1,3}$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(100))
  .safeParse(process.argv[2]);

if (!count.success || process.argv.length !== 3) {
  console.error("使い方：issue-invite.ts <回数（1〜100）>");
  process.exitCode = 1;
} else {
  try {
    const db = await openDb(loadConfig(process.env));
    const code = randomToken();
    try {
      await db.query("insert into invites (code_hash, uses_remaining) values ($1, $2)", [
        inviteDigest(code),
        count.data,
      ]);
    } finally {
      await db.close();
    }
    console.log(code);
  } catch {
    console.error("招待コードを発行できませんでした。接続先と移行の状態を確認してください。");
    process.exitCode = 1;
  }
}
