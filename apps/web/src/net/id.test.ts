import { CommandEnvelope } from "@aurora/contracts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { httpEntry } from "../features/entry/api.ts";
import { prepareCommand } from "./commands.ts";
import { newId } from "./id.ts";

// スマホから http で開くと、crypto.randomUUID がない。
beforeEach(() => {
  vi.stubGlobal("crypto", { getRandomValues: crypto.getRandomValues.bind(crypto) });
});
afterEach(() => vi.unstubAllGlobals());

it("安全でない接続でも、重ならない UUID v4 を作る", () => {
  const ids = Array.from({ length: 200 }, newId);
  expect(new Set(ids).size).toBe(200);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
});

it("安全でない接続でも、命令を送れる", async () => {
  const command = vi.fn().mockResolvedValue({ ok: true });
  await prepareCommand({ command }, { type: "profile.set_call_name", callName: "社長" }).send();
  expect(CommandEnvelope.safeParse(command.mock.calls[0]?.[0]).success).toBe(true);
});

it("安全でない接続でも、同意を送れる", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));
  vi.stubGlobal("fetch", fetch);
  await expect(httpEntry.accept("draft-1")).resolves.toBe(true);
  expect(CommandEnvelope.safeParse(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).success).toBe(true);
});
