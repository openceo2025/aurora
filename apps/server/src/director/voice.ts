import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ArtifactRef } from "@aurora/contracts";

const repository = fileURLToPath(new URL("../../../../", import.meta.url));

export function readRecordedVoice(root = repository) {
  return async (file: string): Promise<ArtifactRef | undefined> => {
    if (!/^assets\/voice\/[a-z][a-z0-9_]*\/(oshi|ceo)\/[a-z][a-z0-9_]*\.ogg$/u.test(file)) return undefined;
    try {
      if (!(await stat(path.join(root, file))).isFile()) return undefined;
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
      throw error;
    }
    return ArtifactRef.parse({ id: randomUUID(), kind: "audio", mime: "audio/ogg", url: "/" + file });
  };
}
