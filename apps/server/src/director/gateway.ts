import { setTimeout } from "node:timers/promises";
import type { UserId } from "@aurora/contracts";
import { z } from "zod";
import type { createGateway } from "../gateway/index.ts";
import type { GenerationRequest } from "../gateway/requests.ts";
import { GenerationError } from "../jobs/types.ts";

type Gateway = Pick<ReturnType<typeof createGateway>, "get" | "submitPrivate" | "takePrivateText" | "workOne">;
export type TextJudgment = "allowed" | "blocked" | "crisis";
export interface DirectorAI {
  inspect(userId: UserId, key: string, text: string): Promise<TextJudgment>;
  generate(userId: UserId, key: string, prompt: string, temperature: number): Promise<string | undefined>;
}

export function connectDirectorGateway(gateway: Gateway, model: string): DirectorAI {
  async function execute(userId: UserId, key: string, request: GenerationRequest) {
    let job = await gateway.submitPrivate(userId, key, request);
    const end = Date.now() + 150_000;
    while (!job.result && Date.now() < end) {
      if (!(await gateway.workOne(job.id))) await setTimeout(150);
      const updated = await gateway.get(userId, key);
      if (!updated) throw new GenerationError("provider_unknown");
      job = updated;
    }
    if (!job.result) throw new GenerationError("provider_unknown");
    if (!job.result.ok) throw new GenerationError(job.result.code);
    const text = await gateway.takePrivateText(userId, key);
    if (text === undefined) throw new GenerationError("provider_unknown");
    return text;
  }

  const Judgment = z.object({ allowed: z.boolean(), crisis: z.boolean() });
  return {
    async inspect(userId, key, text) {
      const raw = await execute(userId, key, { kind: "moderation", request: { text, forRelease: false } });
      const parsed = Judgment.parse(JSON.parse(raw));
      return parsed.crisis ? "crisis" : parsed.allowed ? "allowed" : "blocked";
    },
    async generate(userId, key, prompt, temperature) {
      return execute(userId, key, {
        kind: "text",
        route: "house",
        request: {
          model,
          system: prompt,
          messages: [{ role: "user", content: "場面に沿って返事をしてください。" }],
          maxOutputTokens: 220,
          temperature,
        },
      });
    },
  };
}
