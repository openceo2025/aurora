import { createHash, randomUUID } from "node:crypto";
import { link, mkdir, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import type { StoragePort } from "@aurora/contracts";
import { z } from "zod";

export const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

function missing(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export function createDiskStorage(root: string): StoragePort {
  const directory = path.resolve(root);
  const file = (key: string) => path.join(directory, z.uuid().parse(key).toLowerCase());
  async function get(key: string) {
    try {
      return await readFile(file(key));
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }

  return {
    get,
    async put(key, bytes) {
      const target = file(key);
      const sha256 = digest(bytes);
      await mkdir(directory, { recursive: true });
      const existing = await get(key);
      if (existing && digest(existing) !== sha256) throw new Error("同じ作品の保存内容が一致しません。");
      if (!existing) {
        const temporary = path.join(directory, `.${randomUUID()}.tmp`);
        const handle = await open(temporary, "wx", 0o600);
        try {
          try {
            await handle.writeFile(bytes);
            await handle.sync();
          } finally {
            await handle.close();
          }
          try {
            await link(temporary, target);
          } catch (error) {
            if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
            const saved = await get(key);
            if (!saved || digest(saved) !== sha256) {
              throw new Error("同じ作品の保存内容が一致しません。", { cause: error });
            }
          }
        } finally {
          await unlink(temporary);
        }
      }
      return { url: `/media/${key.toLowerCase()}`, sha256 };
    },
    async delete(key) {
      try {
        await unlink(file(key));
      } catch (error) {
        if (!missing(error)) throw error;
      }
    },
  };
}
