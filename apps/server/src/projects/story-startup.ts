import type { Ports } from "@aurora/contracts";
import { z } from "zod";
import { ConfigError, type Config } from "../config.ts";
import type { Db } from "../db/types.ts";
import { appendEvent } from "../events/store.ts";
import { createLedger } from "../ledger/index.ts";
import { ProviderRejected } from "../providers/errors.ts";
import { createModerationPort } from "../providers/moderation.ts";
import { loadPrices, textPrice } from "../providers/prices.ts";
import { createSafetyModerationPort, layerModeration } from "../providers/safety-moderation.ts";
import { createDiskStorage } from "../providers/storage.ts";
import { createCompatibleTextPort, deepInfraBaseUrl } from "../providers/text.ts";
import { buildStoryRuntime } from "./story-runtime.ts";

const positive = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number)
  .pipe(z.number().int().positive());
const model = z.string().trim().min(1).max(180);
const Settings = z.object({
  AURORA_LIVE_OFFICE: z.enum(["0", "1"]).optional(),
  AURORA_LIVE_REVIEW: z.enum(["0", "1"]).optional(),
  WORKS_ORIGIN: z.url().optional(),
  OPENAI_API_KEY: z.string().trim().min(1),
  TEXT_HOUSE_API_KEY: z.string().trim().min(1),
  TEXT_HOUSE_MODEL: model,
  STORY_MODERATION_MODEL: model,
  STORY_MEDIA_DIR: z.string().trim().min(1),
  STORY_JOB_ESTIMATE_MICRO_USD: positive,
  STORY_USER_CAP_MICRO_USD: positive,
  STORY_GLOBAL_CAP_MICRO_USD: positive,
});

export function loadStorySettings(env: NodeJS.ProcessEnv, config: Config) {
  if (!env.AURORA_LIVE_STORY || env.AURORA_LIVE_STORY === "0") return undefined;
  if (env.AURORA_LIVE_STORY !== "1" || env.AURORA_LOCAL_STORY === "1" || config.authMode !== "google") {
    throw new ConfigError([
      {
        name: "AURORA_LIVE_STORY",
        reason: "1で有効にし、Google認証を使用してください。試用モードとの併用はできません",
      },
    ]);
  }
  const parsed = Settings.safeParse({ ...env, WORKS_ORIGIN: env.WORKS_ORIGIN?.trim() || undefined });
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map(({ path }) => ({
        name: String(path[0]),
        reason: "有効な値を設定してください",
      })),
    );
  }
  const settings = parsed.data;
  if (
    settings.STORY_JOB_ESTIMATE_MICRO_USD > settings.STORY_USER_CAP_MICRO_USD ||
    settings.STORY_USER_CAP_MICRO_USD > settings.STORY_GLOBAL_CAP_MICRO_USD
  ) {
    throw new ConfigError([
      {
        name: "STORY_JOB_ESTIMATE_MICRO_USD",
        reason: "段ごとの見積もり、利用者上限、全体上限の順に大きくしてください",
      },
    ]);
  }
  if (!config.consent.countries.includes("米国")) {
    throw new ConfigError([{ name: "PROCESSING_COUNTRIES", reason: "DeepInfraの処理国である米国を含めてください" }]);
  }
  if (settings.WORKS_ORIGIN) {
    const url = new URL(settings.WORKS_ORIGIN);
    if (
      url.protocol !== "https:" ||
      url.href !== url.origin + "/" ||
      url.hostname === new URL(config.publicOrigin).hostname
    ) {
      throw new ConfigError([{ name: "WORKS_ORIGIN", reason: "本体とは別ホストのHTTPSオリジンを指定してください" }]);
    }
  }
  return settings;
}

async function unsupported(): Promise<never> {
  throw new ProviderRejected(false);
}

export async function prepareStoryRuntime(
  settings: NonNullable<ReturnType<typeof loadStorySettings>>,
  request?: Parameters<typeof createCompatibleTextPort>[0]["request"],
) {
  const generationModel = settings.TEXT_HOUSE_MODEL;
  const moderationModel = settings.STORY_MODERATION_MODEL;
  const book = await loadPrices();
  const routes = [...new Set([generationModel, moderationModel])].map((model) => ({
    model,
    price: textPrice(book, "deepinfra", model),
  }));
  const house = createCompatibleTextPort({
    baseUrl: deepInfraBaseUrl,
    apiKey: settings.TEXT_HOUSE_API_KEY,
    routes,
    request,
  });
  const ports: Ports = {
    text: {
      house,
      premium: {
        stream() {
          throw new ProviderRejected(false);
        },
      },
    },
    moderation: layerModeration(
      createSafetyModerationPort(settings.OPENAI_API_KEY, request),
      createModerationPort(house, moderationModel),
    ),
    image: { generate: unsupported },
    music: { generate: unsupported },
    speech: { speak: unsupported },
    video: { compose: unsupported },
    storage: createDiskStorage(settings.STORY_MEDIA_DIR),
  };
  return (config: Config, db: Db) => {
    const ledger = createLedger({
      db,
      now: () => new Date(),
      appendWalletChanged: (tx, id, event) =>
        appendEvent(tx, id, new Date().toISOString(), event).then(() => undefined),
    });
    return buildStoryRuntime({
      config,
      db,
      ledger,
      welcomeEnergy: true,
      officeProduction: settings.AURORA_LIVE_OFFICE === "1",
      reviewMode: settings.AURORA_LIVE_REVIEW === "1" ? "model" : undefined,
      worksOrigin: settings.WORKS_ORIGIN,
      ports,
      models: { text: generationModel, image: "disabled" },
      prices: { story: { standard: 2000 } },
      quote: () => ({
        estimateMicroUsd: settings.STORY_JOB_ESTIMATE_MICRO_USD,
        userCapMicroUsd: settings.STORY_USER_CAP_MICRO_USD,
        globalCapMicroUsd: settings.STORY_GLOBAL_CAP_MICRO_USD,
        reserveMilliEnergy: 0,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
    });
  };
}
