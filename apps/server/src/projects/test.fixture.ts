import { AgentId, HomeId, HomeView, UserId, type Ports, type Recipe } from "@aurora/contracts";
import { buildApp } from "../app.ts";
import { createFakeAuth } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { createLedger } from "../ledger/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { createProjects, type ProjectOptions } from "./index.ts";
import { loadProjectRecipes } from "./recipe-data.ts";
import { readProjectViews } from "./records.ts";

export const author = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
export const other = UserId.parse("bbbbbbbb-0000-4000-8000-000000000002");
export const homeId = HomeId.parse("dddddddd-0000-4000-8000-000000000001");
const lead = AgentId.parse("eeeeeeee-0000-4000-8000-000000000001");

export const safePage =
  "<!doctype html><html lang=ja><head><meta charset=utf-8><title>診断</title></head>" +
  "<body><main><h1>今日の気分</h1><details><summary>元気</summary><p>丘へ出かけよう。</p></details></main></body></html>";

export function recipePorts(): Ports {
  const ports = createFakePorts({ costMicroUsd: 10 });
  const fake = ports.text.house;
  ports.text.house = {
    async *stream(input, context) {
      if (input.system.includes("HTMLだけ")) {
        yield { type: "done", text: safePage, usage: { costMicroUsd: 5 } };
      } else if (input.system.includes("ショートストーリーの本文だけ")) {
        const surprise = input.messages.some(
          ({ content }) => typeof content === "string" && content.includes('"choice":"surprise"'),
        );
        yield {
          type: "done",
          text: surprise ? "思いがけない光が窓辺に残った。" : "小さな光が窓辺に残った。",
          usage: { costMicroUsd: 5 },
        };
      } else {
        yield* fake.stream(input, context);
      }
    },
  };
  return ports;
}

export async function setupProject(
  db: Db,
  now: () => Date,
  options: {
    ports?: Ports;
    firstSession?: boolean;
    recipes?: Recipe[];
    prices?: ProjectOptions["prices"];
    prepareWallet?: boolean;
  } = {},
) {
  const recipes = options.recipes ?? (await loadProjectRecipes());
  const ports = options.ports ?? recipePorts();
  const ledger = createLedger({
    db,
    now,
    async appendWalletChanged(tx, userId, event) {
      await appendEvent(tx, userId, now().toISOString(), event);
    },
  });
  if (options.prepareWallet !== false) {
    await ledger.changeEnergy(author, "gift", { kind: "grant_gift", ref: "welcome", milliEnergy: 8000 });
  }
  const projects = createProjects({
    db,
    now,
    ledger,
    ports,
    recipes,
    prices: options.prices ?? Object.fromEntries(recipes.map(({ id }) => [id, { standard: 1000 }])),
    models: { text: "fake", image: "fake" },
    quote: () => ({
      userCapMicroUsd: 60_000,
      globalCapMicroUsd: 60_000,
      estimateMicroUsd: 1000,
      reserveMilliEnergy: 0,
      milliYenPerUsd: 150_000,
      markupPermille: 2500,
    }),
    isFirstSession: () => options.firstSession ?? false,
  });
  const app = await buildApp({
    db,
    now,
    config: loadConfig({ NODE_ENV: "test" }),
    auth: createFakeAuth("test"),
    game: {
      commands: projects.commands,
      async projection(tx, userId) {
        const profile = { userId, displayName: "", accepted: true, monthlySpendCapYen: 0 };
        const content = await readProjectViews(tx, userId, homeId);
        const home = HomeView.parse({
          id: homeId,
          front: "ceo",
          leadAgentId: lead,
          agents: [
            {
              id: lead,
              name: "秘書",
              role: "secretary",
              look: { kind: "catalogue", id: "m001" },
              personality: { kind: "catalogue", id: "steady" },
              agencyId: "house",
              callName: "社長",
              activity: "idle",
              emotion: "neutral",
              intensity: 1,
              skills: [],
              gallery: [],
            },
          ],
          ...content,
          primitives: ["text", "code", "image"],
          recipes: recipes.map(({ id }) => id),
          items: [],
          milestones: [],
          dailyAuto: false,
        });
        return { profile, homes: userId === author ? [home] : [] };
      },
    },
  });
  return { app, projects, ledger, ports };
}
