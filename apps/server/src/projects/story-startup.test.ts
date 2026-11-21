import { UserId, WorldView } from "@aurora/contracts";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import { cookieNames, digest, randomToken } from "../auth/cookies.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { createLedger } from "../ledger/index.ts";
import { loadStorySettings, prepareStoryRuntime } from "./story-startup.ts";

const model = "deepseek-ai/DeepSeek-V4.1-Flash";
const config = loadConfig({
  NODE_ENV: "test",
  AUTH_MODE: "google",
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "test-secret",
  CONSENT_VERSION: "draft-1",
  PROCESSING_COUNTRIES: "米国",
  PUBLIC_ORIGIN: "https://aurora.example",
});
const env = {
  AURORA_LIVE_STORY: "1",
  TEXT_HOUSE_API_KEY: "test-key",
  TEXT_HOUSE_MODEL: model,
  STORY_MODERATION_MODEL: model,
  STORY_MEDIA_DIR: ".",
  STORY_JOB_ESTIMATE_MICRO_USD: "1000",
  STORY_USER_CAP_MICRO_USD: "10000",
  STORY_GLOBAL_CAP_MICRO_USD: "20000",
};

it("明示有効化を要求し、無効な設定や未登録単価を拒否する", async () => {
  expect(loadStorySettings({}, config)).toBeUndefined();
  expect(() => loadStorySettings({ ...env, AURORA_LOCAL_STORY: "1" }, config)).toThrow("AURORA_LIVE_STORY");
  expect(() => loadStorySettings(env, loadConfig({ NODE_ENV: "test" }))).toThrow("Google認証");
  expect(() => loadStorySettings({ ...env, STORY_GLOBAL_CAP_MICRO_USD: "1" }, config)).toThrow("STORY_JOB_ESTIMATE");
  expect(() => loadStorySettings({ ...env, TEXT_HOUSE_API_KEY: "" }, config)).toThrow("TEXT_HOUSE_API_KEY");
  await expect(
    prepareStoryRuntime({
      ...loadStorySettings(env, config)!,
      STORY_MODERATION_MODEL: "unset",
    }),
  ).rejects.toThrow("有効な原価");
});

it("通常の認証経路から物語を制作し、指定先への模擬リクエストで公開前に審査する", async () => {
  const root = await mkdtemp(join(tmpdir(), "aurora-story-startup-"));
  const db = await createPgliteDb();
  let app: Awaited<ReturnType<Awaited<ReturnType<typeof prepareStoryRuntime>>>> | undefined;
  const request = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(options?.body));
    expect(body.model).toBe(model);
    const system = body.messages[0].content;
    const text = system.includes("内容検査を行う")
      ? '{"allowed":true,"reasons":[],"crisis":false}'
      : body.response_format
        ? '{"setting":"駅","choice":"待つ","ending":"会えた"}'
        : "やがて雨はやんだ。";
    return new Response(
      "data: " +
        JSON.stringify({
          choices: [{ delta: { content: text }, finish_reason: "stop" }],
          usage: { prompt_tokens: 2, completion_tokens: 2 },
        }) +
        "\n\ndata: [DONE]\n\n",
    );
  });
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    const user = UserId.parse(randomUUID());
    const browser = randomToken();
    const token = randomToken();
    await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,'test','試験',now())", [user]);
    await db.query("insert into sessions (token_hash,user_id,expires_at) values ($1,$2,now()+interval '1 day')", [
      digest(config.sessionSecret, "session", browser, token),
      user,
    ]);
    await db.query(
      "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
      [user, config.consent.version, config.consent.countries],
    );
    await createLedger({ db, now: () => new Date(), async appendWalletChanged() {} }).changeEnergy(user, "fixture", {
      kind: "grant_gift",
      ref: "fixture",
      milliEnergy: 5000,
    });
    const settings = loadStorySettings({ ...env, STORY_MEDIA_DIR: root }, config)!;
    const build = await prepareStoryRuntime(settings, request);
    const server = await build(config, db);
    app = server;
    expect(request).not.toHaveBeenCalled();
    const headers = {
      origin: config.publicOrigin,
      cookie: cookieNames.browser + "=" + browser + "; " + cookieNames.session + "=" + token,
    };
    const command = async (command: object) => {
      const response = await server.inject({
        method: "POST",
        url: "/api/command",
        headers,
        payload: { commandId: randomUUID(), command },
      });
      expect(response.json()).toMatchObject({ ok: true });
    };
    const home = async () => WorldView.parse((await server.inject({ url: "/api/view", headers })).json()).homes[0];
    await command({
      type: "home.create",
      front: "oshi",
      build: {
        name: "H14",
        look: { kind: "catalogue", id: "h14" },
        personality: { kind: "catalogue", id: "gentle" },
        voiceId: "demo",
      },
    });
    await command({ type: "project.start", recipeId: "story", homeId: (await home())?.id, brief: "雨" });
    await vi.waitFor(async () => expect((await home())?.questions).toHaveLength(1), { timeout: 6000 });
    await command({ type: "question.answer", questionId: (await home())?.questions[0]?.id, optionId: "warm" });
    await vi.waitFor(async () => expect((await home())?.works[0]?.state).toBe("private"), { timeout: 6000 });
    const url = (await home())?.works[0]?.parts[0]?.url;
    expect((await server.inject({ url, headers })).body).toBe("やがて雨はやんだ。");
    expect(request.mock.calls.some(([, options]) => String(options?.body).includes("公開前の検査"))).toBe(true);
  } finally {
    await app?.close();
    await db.close();
    await rm(root, { recursive: true });
  }
}, 20_000);
