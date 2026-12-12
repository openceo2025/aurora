import type { TextPort } from "@aurora/contracts";
import { z } from "zod";
import { ConfigError, type Config, type EnvSource } from "../config.ts";
import type { GenerationRequest } from "../gateway/requests.ts";
import { createHousePorts, type HouseOptions } from "../providers/house.ts";
import { isStaffRequest } from "../staff/local-model.ts";

/** 手元の試用で、実AIに使ってよい1日（日本時間）の原価。全員の合計（マイクロドル）。 */
export const liveDailyCapMicroUsd = 500_000;
/** 実AIの呼び出し1回の見込み（マイクロドル）。 */
export const liveCallEstimateMicroUsd = 10_000;

const model = z.string().trim().min(1).max(180);
const Settings = z.object({
  TEXT_HOUSE_API_KEY: z.string().trim().min(1),
  TEXT_HOUSE_MODEL: model,
  TEXT_HOUSE_FALLBACK_MODEL: model.optional(),
});
export type LocalLiveSettings = z.infer<typeof Settings>;

/**
 * 手元の試用の社員を、実AIにする設定（T-121）。AURORA_LOCAL_LIVE=1 は `try:live` がその起動だけに渡す。
 * 手元の試用（AURORA_LOCAL_STORY=1、開発用、偽の認証、127.0.0.1）でなければ断る。
 */
export function loadLocalLive(env: EnvSource, config: Config): LocalLiveSettings | undefined {
  const value = env.AURORA_LOCAL_LIVE;
  if (!value || value === "0") return undefined;
  if (
    value !== "1" ||
    env.AURORA_LOCAL_STORY !== "1" ||
    config.env !== "development" ||
    config.authMode !== "fake" ||
    config.host !== "127.0.0.1"
  ) {
    throw new ConfigError([
      { name: "AURORA_LOCAL_LIVE", reason: "手元の試用でだけ使えます。try:live で起こしてください" },
    ]);
  }
  const parsed = Settings.safeParse({
    ...env,
    TEXT_HOUSE_FALLBACK_MODEL: env.TEXT_HOUSE_FALLBACK_MODEL?.trim() || undefined,
  });
  if (!parsed.success) {
    const names = new Set(parsed.error.issues.map(({ path }) => String(path[0])));
    throw new ConfigError([...names].map((name) => ({ name, reason: "有効な値を設定してください" })));
  }
  if (parsed.data.TEXT_HOUSE_FALLBACK_MODEL === parsed.data.TEXT_HOUSE_MODEL) {
    throw new ConfigError([{ name: "TEXT_HOUSE_FALLBACK_MODEL", reason: "標準と別のモデルを指定してください" }]);
  }
  return parsed.data;
}

export interface LocalLive {
  /** 標準のモデル。 */
  model: string;
  /** 社員の返事だけを実AIに頼み、ほかの文章は next（模擬）に渡す。 */
  staff(next: TextPort): TextPort;
  /** 実AIに頼む依頼の、見込みと上限。模擬が答える依頼は undefined。 */
  budget(input: GenerationRequest): { estimate: number; cap: number } | undefined;
  /** 起動したときにターミナルへ出す文。鍵は入れない。 */
  notice: string;
}

/** 実AIの社員を用意する。単価のないモデルは、ここで断る。通信はしない。request は試験で差し込む。 */
export async function prepareLocalLive(
  settings: LocalLiveSettings,
  request?: HouseOptions["request"],
): Promise<LocalLive> {
  const { TEXT_HOUSE_API_KEY: apiKey, TEXT_HOUSE_MODEL: model, TEXT_HOUSE_FALLBACK_MODEL: fallbackModel } = settings;
  const { text } = await createHousePorts({ apiKey, model, fallbackModel, request });
  return {
    model,
    staff: (next) => ({
      stream: (input, context) => (isStaffRequest(input) ? text : next).stream(input, context),
    }),
    budget: (input) =>
      input.kind === "text" && isStaffRequest(input.request)
        ? { estimate: liveCallEstimateMicroUsd, cap: liveDailyCapMicroUsd }
        : undefined,
    notice: [
      `社員は実AIです（${model}${fallbackModel ? `、控え ${fallbackModel}` : ""}）。頼むと、費用がかかります。`,
      `1日の上限は、全員の合計で ${liveDailyCapMicroUsd / 1_000_000} ドルです（日本時間の0時に戻ります）。`,
      "同じ Wi-Fi の人も、この上限の中で頼めます。信用できる Wi-Fi でだけ使ってください。",
    ].join("\n"),
  };
}
