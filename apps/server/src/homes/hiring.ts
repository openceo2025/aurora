import { Coins, LookId, PersonalityId } from "@aurora/contracts";
import { LedgerError } from "@aurora/core";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import { commandHandler, failure } from "../commands/types.ts";
import type { createLedger } from "../ledger/index.ts";
import { addAgent, newAgent } from "./commands.ts";

const Terms = z.object({
  priceCoins: Coins.positive(),
  candidates: z
    .array(
      z.object({
        lookId: LookId,
        name: z.string().trim().min(1).max(20),
        personality: PersonalityId,
        description: z.string().min(1),
      }),
    )
    .length(3)
    .refine((list) => new Set(list.map(({ lookId }) => lookId)).size === list.length),
});
export type HiringTerms = z.infer<typeof Terms>;

export async function loadHiringTerms() {
  return Terms.parse(
    JSON.parse(await readFile(new URL("../../../../content/fronts/ceo/hiring.json", import.meta.url), "utf8")),
  );
}

export function hireStaff(terms: HiringTerms, ledger: Pick<ReturnType<typeof createLedger>, "changeCoinsIn">) {
  return commandHandler("shop.hire", async ({ homeId, build }, context) => {
    const home = context.view.homes.find(({ id, front }) => id === homeId && front === "ceo");
    if (!home) return failure("not_found");
    const candidate = terms.candidates.find(
      ({ lookId }) => build.look.kind === "catalogue" && lookId === build.look.id,
    );
    if (!candidate) return failure("invalid");
    const existing = home.agents.find(({ role, look }) => role === "staff" && look.id === candidate.lookId);
    if (existing) return { ok: true, data: { agentId: existing.id } };
    const ref = `hire:${homeId}:${candidate.lookId}`;
    try {
      await ledger.changeCoinsIn(context.tx, context.userId, context.at, ref, {
        kind: "spend",
        ref,
        coins: -terms.priceCoins,
      });
    } catch (error) {
      if (error instanceof LedgerError && error.code === "not_enough_coins")
        return { ok: false, code: "not_enough_coins", message: "雇用に必要なコインが足りません。" };
      throw error;
    }
    const agent = newAgent({
      role: "staff",
      name: candidate.name,
      look: { kind: "catalogue", id: candidate.lookId },
      personality: { kind: "catalogue", id: candidate.personality },
    });
    await addAgent(context, homeId, agent);
    await context.emit({ type: "home.changed" }, homeId);
    return { ok: true, data: { agentId: agent.id } };
  });
}
