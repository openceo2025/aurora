import { CreativeGenre } from "@aurora/contracts";
import { z } from "zod";

const Draft = z.object({ genre: CreativeGenre.optional(), material: z.string().max(500) });

export function readAtelierDraft(key: string) {
  try {
    const draft = Draft.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    if (draft.success) return draft.data;
  } catch {
    // Privacy modes may block browser storage.
  }
  return { material: "" };
}

export function persistAtelierDraft(key: string, draft: z.infer<typeof Draft>) {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // The scene remains usable without durable browser storage.
  }
}
