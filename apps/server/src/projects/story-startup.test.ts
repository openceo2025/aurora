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
import { staffMarker } from "../staff/index.ts";
import { buildLocalMinigame } from "./local-minigame.ts";
import { buildLocalStory } from "./local-preview.ts";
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
  WORKS_ORIGIN: "https://works.example",
  STORY_MEDIA_DIR: ".",
  STORY_JOB_ESTIMATE_MICRO_USD: "1000",
  STORY_USER_CAP_MICRO_USD: "10000",
  STORY_GLOBAL_CAP_MICRO_USD: "20000",
};

it("明示有効化を要求し、無効な設定や未登録単価を拒否する", async () => {
  expect(loadStorySettings({}, config)).toBeUndefined();
  expect(() => loadStorySettings({ ...env, WORKS_ORIGIN: config.publicOrigin }, config)).toThrow("WORKS_ORIGIN");
  expect(() => loadStorySettings({ ...env, AURORA_LOCAL_STORY: "1" }, config)).toThrow("AURORA_LIVE_STORY");
  expect(() => loadStorySettings(env, loadConfig({ NODE_ENV: "test" }))).toThrow("Google認証");
  expect(() => loadStorySettings({ ...env, STORY_GLOBAL_CAP_MICRO_USD: "1" }, config)).toThrow("STORY_JOB_ESTIMATE");
  expect(() => loadStorySettings({ ...env, TEXT_HOUSE_API_KEY: "" }, config)).toThrow("TEXT_HOUSE_API_KEY");
  await expect(prepareStoryRuntime(loadStorySettings({ ...env, TEXT_HOUSE_MODEL: "unset" }, config)!)).rejects.toThrow(
    "有効な原価",
  );
});

it("検査の設定は読まない。控えのモデルは標準と別で単価があるものにする（T-095）", async () => {
  // 以前の検査の設定が残っていても、読まずに起動できる。
  const settings = loadStorySettings({ ...env, STORY_SAFETY: "none", STORY_MODERATION_MODEL: "unset" }, config);
  expect(settings).toMatchObject({ TEXT_HOUSE_MODEL: model, TEXT_HOUSE_FALLBACK_MODEL: undefined });
  expect(settings).not.toHaveProperty("STORY_SAFETY");
  expect(settings).not.toHaveProperty("STORY_MODERATION_MODEL");
  expect(() => loadStorySettings({ ...env, TEXT_HOUSE_FALLBACK_MODEL: model }, config)).toThrow(
    "TEXT_HOUSE_FALLBACK_MODEL",
  );
  const request = vi.fn<typeof fetch>();
  await expect(
    prepareStoryRuntime(loadStorySettings({ ...env, TEXT_HOUSE_FALLBACK_MODEL: "unset" }, config)!, request),
  ).rejects.toThrow("有効な原価");
  expect(request).not.toHaveBeenCalled();
});

it("港を DeepInfra でつなぎ、標準が断ったら控えで文章を書く。検査は呼ばない（T-095）", async () => {
  const glm = "zai-org/GLM-5.3-Flash";
  const root = await mkdtemp(join(tmpdir(), "aurora-story-harbour-"));
  const db = await createPgliteDb();
  let app: Awaited<ReturnType<Awaited<ReturnType<typeof prepareStoryRuntime>>>> | undefined;
  const calls: { model: string; key: string; draft: boolean; system: string }[] = [];
  const request = vi.fn<typeof fetch>(async (url, options) => {
    expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
    const body = JSON.parse(String(options?.body));
    const system: string = body.messages[0].content;
    const draft = system.includes("汐灯港の文章の仕事");
    calls.push({ model: body.model, key: new Headers(options?.headers).get("Idempotency-Key") ?? "", draft, system });
    if (draft && body.model === glm) return new Response("busy", { status: 429 });
    const text = draft
      ? JSON.stringify({ title: "灯台守の手紙", body: "嵐の夜、灯台守は古い手紙を開いた。" })
      : system.includes(staffMarker)
        ? "朝市の案内の組み立てを考えました。"
        : "";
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
    await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,'harbour','港',now())", [
      user,
    ]);
    await db.query("insert into sessions (token_hash,user_id,expires_at) values ($1,$2,now()+interval '1 day')", [
      digest(config.sessionSecret, "session", browser, token),
      user,
    ]);
    await db.query(
      "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
      [user, config.consent.version, config.consent.countries],
    );
    const settings = loadStorySettings(
      {
        ...env,
        TEXT_HOUSE_MODEL: glm,
        TEXT_HOUSE_FALLBACK_MODEL: model,
        STORY_MEDIA_DIR: root,
        AURORA_LIVE_HARBOUR: "1",
      },
      config,
    )!;
    app = await (await prepareStoryRuntime(settings, request))(config, db);
    const server = app;
    const headers = {
      origin: config.publicOrigin,
      cookie: cookieNames.browser + "=" + browser + "; " + cookieNames.session + "=" + token,
    };
    const command = async (command: object) =>
      (
        await server.inject({
          method: "POST",
          url: "/api/command",
          headers,
          payload: { commandId: randomUUID(), command },
        })
      ).json();
    const view = async () => WorldView.parse((await server.inject({ url: "/api/view", headers })).json());
    const workId = randomUUID();
    expect(
      await command({ type: "harbour.commission", workId, companyId: "studio", kind: "text", brief: "灯台の手紙" }),
    ).toMatchObject({ ok: true });
    await vi.waitFor(async () => expect((await view()).harbour?.works[0]?.state).toBe("drafted"), { timeout: 6000 });
    expect((await view()).harbour?.works[0]).toMatchObject({ title: "灯台守の手紙" });
    expect(await command({ type: "harbour.release", workId })).toMatchObject({ ok: true, data: { coins: 120 } });

    // 呼ぶのは文章を書く依頼だけ。標準が断った分を、控えで書く。
    expect(calls.map(({ model, draft }) => [model, draft])).toEqual([
      [glm, true],
      [model, true],
    ]);
    expect(calls[1]?.key).toBe(`${calls[0]?.key}:fallback`);

    // 航海記録と社員（T-098）。社員は、記録の会社の社員として DeepInfra で働く。
    for (const step of [
      { type: "harbour.begin", player: "汐見" },
      { type: "harbour.listen" },
      { type: "harbour.choose", partner: "kai" },
      { type: "harbour.found", name: "汐風制作室" },
    ]) {
      expect(await command(step)).toMatchObject({ ok: true });
    }
    const runId = randomUUID();
    expect(
      await command({
        type: "staff.ask",
        runId,
        workId: randomUUID(),
        companyId: "studio",
        text: "朝市の案内を作って",
      }),
    ).toMatchObject({ ok: true });
    await vi.waitFor(async () => expect((await view()).staff?.runs[0]).toMatchObject({ id: runId, state: "done" }), {
      timeout: 6000,
    });
    expect((await view()).harbour?.record).toMatchObject({ companies: [{ id: "studio", agent: "カイ" }] });
    expect(
      calls.slice(2).map(({ model, system }) => [model, system.includes("汐風制作室で働くAIの社員、カイです")]),
    ).toEqual([[glm, true]]);
    expect((await server.inject({ url: "/api/harbour/portraits/studio", headers })).statusCode).toBe(404);
  } finally {
    await app?.close();
    await db.close();
    await rm(root, { recursive: true });
  }
}, 20_000);

it("ローカルの試用で、記録を始め、模擬の社員が作った作品を街に出してコインを受け取る（T-098）", async () => {
  const root = await mkdtemp(join(tmpdir(), "aurora-local-harbour-"));
  const db = await createPgliteDb();
  const local = loadConfig({ NODE_ENV: "test" });
  let app: Awaited<ReturnType<typeof buildLocalStory>> | undefined;
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    app = await buildLocalStory(local, db, root, { staffDelayMs: 0 });
    const server = app;
    const headers = { origin: local.publicOrigin };
    const command = async (command: object) =>
      (
        await server.inject({
          method: "POST",
          url: "/api/command",
          headers,
          payload: { commandId: randomUUID(), command },
        })
      ).json();
    const view = async () => WorldView.parse((await server.inject({ url: "/api/view" })).json());
    expect((await view()).harbour?.record).toBeNull();
    for (const step of [
      { type: "harbour.begin", player: "汐見" },
      { type: "harbour.listen" },
      { type: "harbour.choose", partner: "mio" },
      { type: "harbour.found", name: "汐風制作室" },
    ]) {
      expect(await command(step)).toMatchObject({ ok: true });
    }
    const workId = randomUUID();
    expect(
      await command({
        type: "staff.ask",
        runId: randomUUID(),
        workId,
        companyId: "studio",
        text: "朝市の案内を作って",
      }),
    ).toMatchObject({ ok: true });
    // 外部のAIは呼ばない。模擬の社員が、書く→読み直す→直す→報告まで進める。
    await vi.waitFor(async () => expect((await view()).staff?.runs[0]?.state).toBe("done"), { timeout: 10_000 });
    expect((await view()).staff?.works[0]?.files.map(({ path }) => path)).toEqual(["朝市の案内を作って.md"]);
    expect(await command({ type: "staff.release", workId })).toEqual({ ok: true, data: { workId, coins: 120 } });
    const after = await view();
    expect(after.wallet.coins).toBe(220);
    expect(after.harbour?.record).toMatchObject({ phase: "harbour", released: 1 });

    // 社員と話す（T-099）。「？」のある頼みで、模擬の社員が1回聞く。答えを待つ間に口を挟み、おまかせで答える。
    const runId = randomUUID();
    await command({
      type: "staff.ask",
      runId,
      workId: randomUUID(),
      companyId: "studio",
      text: "灯台の案内。雰囲気は？",
    });
    await vi.waitFor(
      async () => expect((await view()).staff?.runs[0]?.log.some(({ kind }) => kind === "question")).toBe(true),
      { timeout: 10_000 },
    );
    expect(await command({ type: "staff.say", runId, text: "写真の場所も入れて" })).toMatchObject({ ok: true });
    expect(await command({ type: "staff.answer", runId })).toMatchObject({ ok: true });
    await vi.waitFor(async () => expect((await view()).staff?.runs[0]?.state).toBe("done"), { timeout: 10_000 });
    const talked = (await view()).staff?.runs[0];
    expect(talked?.reply).toContain("雰囲気は「明るく」にしました。");
    expect(talked?.reply).toContain("途中でいただいた「写真の場所も入れて」も受け取りました。");
    expect(talked?.log).toContainEqual(expect.objectContaining({ kind: "said", heard: true }));
    expect(talked?.log).toContainEqual(
      expect.objectContaining({ kind: "question", answer: expect.objectContaining({ by: "omakase" }) }),
    );

    // 作って、開いて、直す（T-101）。ゲームは1つの HTML で、続きの頼みでは同じファイルが新しい版になる。
    const gameId = randomUUID();
    const askGame = async (text: string, workId = gameId) => {
      const runId = randomUUID();
      expect(await command({ type: "staff.ask", runId, workId, companyId: "studio", text })).toMatchObject({
        ok: true,
      });
      await vi.waitFor(
        async () => {
          const run = (await view()).staff?.runs[0];
          // 画面の代わりに、動かした結果を返す（T-103）。画面には、書いたことも出ている。
          const trial = run?.log.find((entry) => entry.kind === "trial" && entry.state === "running");
          if (trial?.kind === "trial") {
            const look = { text: "星ひろい\n牛乳と卵", buttons: ["牛乳と卵を消す"] };
            const report = { errors: [], screens: { opened: look, after: look } };
            await command({ type: "staff.tried", runId, trial: trial.trial, report });
          }
          expect(run).toMatchObject({ id: runId, state: "done" });
          expect(run?.reply).toContain("動かして、エラーが出ないことを確かめました。");
        },
        { timeout: 10_000 },
      );
      return (await view()).staff?.works
        .find(({ id }) => id === workId)
        ?.files.map(({ path, version }) => [path, version]);
    };
    const open = (kind: string) =>
      server.inject({ url: `/api/staff/works/${gameId}/${kind}?path=${encodeURIComponent("ゲーム.html")}` });
    expect(await askGame("指で遊べる小さなゲームを作って")).toEqual([["ゲーム.html", 2]]);
    expect((await open("file")).body).toContain('"speed":1,');
    expect(await askGame("もっと速くして")).toEqual([["ゲーム.html", 3]]);
    expect((await open("file")).body).toContain('"speed":1.6,');
    const page = await open("page");
    expect(page.statusCode).toBe(200);
    expect(page.headers["content-security-policy"]).toContain("connect-src 'none'");

    // アプリに書いたことは、直してもらっても残る（T-119）。
    const listId = randomUUID();
    const openList = async (kind: string) =>
      (await server.inject({ url: `/api/staff/works/${listId}/${kind}?path=${encodeURIComponent("アプリ.html")}` }))
        .body;
    expect(await askGame("買い物リストのアプリを作って", listId)).toEqual([["アプリ.html", 2]]);
    expect(await openList("file")).toContain('"title":"買い物リスト","size":18,');
    const saved = await server.inject({
      method: "PUT",
      url: `/api/staff/works/${listId}/kept`,
      payload: { opening: randomUUID(), seq: 1, entries: [["items", "牛乳と卵"]] },
    });
    expect(saved.statusCode).toBe(204);
    // 社員が動かして確かめた結果（T-103）にも、書いたことは入らない。
    await db.query("delete from staff_messages where content like '%牛乳と卵%'");
    expect(await askGame("もっと見やすくして", listId)).toEqual([["アプリ.html", 3]]);
    expect(await openList("file")).toContain('"size":23,');
    expect(await openList("page")).toContain("牛乳と卵");
    // 社員には渡さない。
    expect(JSON.stringify(await db.query("select content from staff_messages"))).not.toContain("牛乳と卵");
  } finally {
    await app?.close();
    await db.close();
    await rm(root, { recursive: true });
  }
}, 20_000);

it.each([false, true])(
  "初回の贈り物で物語を制作し、発表する。検査は呼ばない（同意済み: %s）",
  async (alreadyAccepted) => {
    const root = await mkdtemp(join(tmpdir(), "aurora-story-startup-"));
    const db = await createPgliteDb();
    let app: Awaited<ReturnType<Awaited<ReturnType<typeof prepareStoryRuntime>>>> | undefined;
    let invalidReview = false;
    const request = vi.fn<typeof fetch>(async (url, options) => {
      expect(String(url)).toBe("https://api.deepinfra.com/v1/openai/chat/completions");
      const body = JSON.parse(String(options?.body));
      expect(body.model).toBe(model);
      const system = body.messages[0].content;
      const text = system.includes("街の作品の評者")
        ? invalidReview
          ? "{}"
          : JSON.stringify({
              scores: { fun: 61, original: 54, finish: 68, clear: 72, moving: 48 },
              good: "雨の終わりが印象に残りました。",
              hint: "最後に人物の行動を添えると伝わります。",
              tags: [],
            })
        : system.includes("診断ページ")
          ? '<!doctype html><html lang="ja"><title>珈琲診断</title><main><h1>珈琲診断</h1><details><summary>深煎り</summary><p>香りを味わう派</p></details></main></html>'
          : system.includes("ミニゲーム1ファイル")
            ? buildLocalMinigame("温室")
            : body.response_format
              ? '{"setting":"駅","choice":"待つ","ending":"会えた"}'
              : "やがて雨はやんだ。<em>文字</em>";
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
      await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,'test','試験',now())", [
        user,
      ]);
      await db.query("insert into sessions (token_hash,user_id,expires_at) values ($1,$2,now()+interval '1 day')", [
        digest(config.sessionSecret, "session", browser, token),
        user,
      ]);
      if (alreadyAccepted) {
        await db.query(
          "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
          [user, config.consent.version, config.consent.countries],
        );
      }
      const settings = loadStorySettings(
        {
          ...env,
          STORY_MEDIA_DIR: root,
          AURORA_LIVE_OFFICE: alreadyAccepted ? "1" : "0",
          AURORA_LIVE_REVIEW: alreadyAccepted ? "1" : "0",
        },
        config,
      )!;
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
      const view = async () => WorldView.parse((await server.inject({ url: "/api/view", headers })).json());
      const home = async () => (await view()).homes[0];
      const consent = { type: "profile.accept", adult: true, consentVersion: config.consent.version };
      expect((await view()).wallet.milliEnergy).toBe(0);
      if (!alreadyAccepted) {
        await Promise.all([command(consent), command(consent)]);
        expect((await view()).wallet.milliEnergy).toBe(60_000);
      }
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
      const current = await home();
      const visit = (homeId: string | undefined, scene?: "intro" | "debut") =>
        server.inject({
          url: "/api/homes/" + homeId + "/scene",
          headers,
          ...(scene && { method: "POST", payload: { scene } }),
        });
      expect((await visit(current?.id)).json()).toMatchObject({
        introduced: false,
        scene: {
          id: "intro",
          lines: expect.arrayContaining([
            { text: expect.stringContaining("僕はAIのつくり手です"), emotion: "neutral" },
            { text: expect.stringContaining("ここで何か一緒に作りませんか"), emotion: "thinking" },
          ]),
        },
      });
      expect((await visit(current?.id, "debut")).statusCode).toBe(409);
      expect((await visit(current?.id, "intro")).statusCode).toBe(204);
      expect((await visit(current?.id)).json()).toEqual({ introduced: true, scene: null });
      expect((await visit(current?.id, "debut")).statusCode).toBe(409);
      const price = current?.recipePrices?.story?.standard;
      expect(price).toBe(2000);
      const start = { type: "project.start", recipeId: "story", homeId: current?.id, brief: "雨" };
      if (!alreadyAccepted) {
        const result = await server.inject({
          method: "POST",
          url: "/api/command",
          headers,
          payload: { commandId: randomUUID(), command: { ...start, expectedMilliEnergy: 1 } },
        });
        expect(result.statusCode).toBe(400);
        expect(result.json()).toMatchObject({ ok: false, message: expect.stringContaining("変わりました") });
        expect((await view()).wallet.milliEnergy).toBe(60_000);
        expect((await home())?.projects).toHaveLength(0);
      }
      await command({ ...start, expectedMilliEnergy: price });
      await vi.waitFor(async () => expect((await home())?.questions).toHaveLength(1), { timeout: 6000 });
      await command({ type: "question.answer", questionId: (await home())?.questions[0]?.id, optionId: "warm" });
      await vi.waitFor(async () => expect((await home())?.works[0]?.state).toBe("private"), { timeout: 6000 });
      await command(consent);
      expect((await view()).wallet.milliEnergy).toBe(58_000);
      const url = (await home())?.works[0]?.parts[0]?.url;
      expect((await server.inject({ url, headers })).body).toBe("やがて雨はやんだ。<em>文字</em>");
      const workId = (await home())?.works[0]?.id;
      const path = "/works/" + workId;
      const read = (host = "works.example") => server.inject({ url: path, headers: { host } });
      const readCard = (host = "works.example") => server.inject({ url: path + "/card.png", headers: { host } });
      expect((await readCard()).statusCode).toBe(404);
      expect((await read()).statusCode).toBe(404);
      await command({ type: "work.release", workId });
      const evaluations = () =>
        request.mock.calls.filter(
          ([url, options]) =>
            String(url).includes("deepinfra") &&
            JSON.parse(String(options?.body)).messages[0].content.includes("街の作品の評者"),
        );
      if (alreadyAccepted) {
        await vi.waitFor(
          async () => expect((await home())?.works[0]?.review).toMatchObject({ source: "model", scores: { fun: 61 } }),
          { timeout: 6000 },
        );
        expect(String(evaluations()[0]?.[1]?.body)).toContain("やがて雨はやんだ。");
      } else expect(evaluations()).toHaveLength(0);
      expect((await home())?.works[0]?.publicUrl).toBe("https://works.example" + path);
      const publicPage = await read();
      expect(publicPage.statusCode).toBe(200);
      expect(publicPage.headers["cache-control"]).toBe("no-store");
      expect(publicPage.body).toContain("&lt;em&gt;文字&lt;/em&gt;");
      expect(publicPage.body).not.toContain("<em>");
      expect(publicPage.body).toContain('property="og:image" content="https://works.example' + path + '/card.png"');
      const card = await readCard();
      expect(card.statusCode).toBe(200);
      expect(card.headers["content-type"]).toBe("image/png");
      expect(card.headers["cache-control"]).toBe("no-store");
      expect(card.rawPayload.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect([card.rawPayload.readUInt32BE(16), card.rawPayload.readUInt32BE(20)]).toEqual([1200, 630]);
      expect((await readCard("aurora.example")).statusCode).toBe(404);
      expect((await read("aurora.example")).statusCode).toBe(404);
      await command({ type: "work.withdraw", workId });
      expect((await read()).statusCode).toBe(404);
      expect((await readCard()).statusCode).toBe(404);
      expect((await visit(current?.id)).json()).toMatchObject({ scene: { id: "debut" } });
      expect((await visit(current?.id, "debut")).statusCode).toBe(204);
      expect((await visit(current?.id, "debut")).statusCode).toBe(204);
      expect((await visit(current?.id)).json()).toEqual({ introduced: true, scene: null });

      await command({
        type: "home.create",
        front: "ceo",
        build: {
          name: "G12",
          look: { kind: "catalogue", id: "g12" },
          personality: { kind: "catalogue", id: "orderly" },
          voiceId: "demo",
        },
      });
      const office = async () => (await view()).homes.find(({ front }) => front === "ceo")!;
      const officeVisit = "/api/homes/" + (await office()).id + "/scene";
      expect((await visit((await office()).id)).json()).toMatchObject({
        introduced: false,
        scene: {
          id: "intro",
          lines: expect.arrayContaining([{ text: expect.stringContaining("秘書を務めます"), emotion: "smile" }]),
        },
      });
      expect((await visit((await office()).id, "intro")).statusCode).toBe(204);
      expect((await office()).recipes).toEqual(alreadyAccepted ? ["quiz", "minigame"] : []);
      if (!alreadyAccepted) return;

      const brief = "友だちに送る珈琲診断";
      await command({
        type: "project.start",
        recipeId: "quiz",
        homeId: (await office()).id,
        brief,
        expectedMilliEnergy: 3000,
      });
      await vi.waitFor(async () => expect((await office()).works[0]?.state).toBe("private"), { timeout: 6000 });
      const quiz = (await office()).works[0]!;
      expect(quiz.title).toBe("珈琲診断");
      expect((await office()).questions).toEqual([]);
      expect(
        request.mock.calls.some(
          ([, options]) => String(options?.body).includes(brief) && String(options?.body).includes("診断ページ"),
        ),
      ).toBe(true);
      const page = quiz.parts[0]?.url + "/page";
      const html = await server.inject({ url: page, headers });
      expect(html.statusCode).toBe(200);
      expect(html.headers["content-type"]).toContain("text/html");
      expect(html.headers["content-security-policy"]).toContain("sandbox");
      expect(html.body).toContain("<summary>深煎り</summary>");
      expect((await server.inject({ url: page })).statusCode).toBe(401);
      const visitor = UserId.parse(randomUUID());
      const visitorBrowser = randomToken();
      const visitorToken = randomToken();
      await db.query(
        "insert into users (id,google_sub,display_name,created_at) values ($1,'visitor','別の利用者',now())",
        [visitor],
      );
      await db.query("insert into sessions (token_hash,user_id,expires_at) values ($1,$2,now()+interval '1 day')", [
        digest(config.sessionSecret, "session", visitorBrowser, visitorToken),
        visitor,
      ]);
      const visitorHeaders = {
        cookie: cookieNames.browser + "=" + visitorBrowser + "; " + cookieNames.session + "=" + visitorToken,
      };
      const visitArcade = () => server.inject({ url: "/api/arcade", headers: visitorHeaders });
      const visitPage = () => server.inject({ url: page, headers: visitorHeaders });
      const visitTown = (filter = "") => server.inject({ url: "/api/town/works" + filter, headers: visitorHeaders });
      const visitStory = () => server.inject({ url: "/api/town/stories/" + workId, headers: visitorHeaders });
      expect((await visitArcade()).statusCode).toBe(403);
      expect((await visitTown()).statusCode).toBe(403);
      await db.query(
        "insert into consents (user_id,consent_version,processing_countries,adult,accepted_at) values ($1,$2,$3,true,now())",
        [visitor, config.consent.version, config.consent.countries],
      );
      expect((await visitPage()).statusCode).toBe(404);
      expect((await visitArcade()).json()).toEqual({ works: [] });
      expect((await visitTown()).json()).toEqual({ works: [] });
      expect((await visitStory()).statusCode).toBe(404);
      expect((await server.inject({ url: officeVisit, headers: visitorHeaders })).statusCode).toBe(404);
      expect(
        (
          await server.inject({
            method: "POST",
            url: officeVisit,
            headers: { ...visitorHeaders, origin: config.publicOrigin },
            payload: { scene: "intro" },
          })
        ).statusCode,
      ).toBe(404);
      expect((await server.inject({ url: "/api/town", headers: visitorHeaders })).json().places).toHaveLength(13);
      await command({ type: "work.release", workId: quiz.id });
      expect((await visit((await office()).id)).json()).toMatchObject({ scene: { id: "debut" } });
      await vi.waitFor(
        async () => expect((await office()).works[0]?.review?.notJudged).toContain("実際の操作と見た目"),
        { timeout: 6000 },
      );
      expect(String(evaluations()[1]?.[1]?.body)).toContain("深煎り");
      expect((await office()).works[0]).toMatchObject({ id: quiz.id, state: "released", venue: "arcade" });
      expect((await office()).works[0]?.publicUrl).toBeUndefined();
      expect((await visitArcade()).json()).toEqual({
        works: [{ id: quiz.id, title: "珈琲診断", pageKey: quiz.parts[0]?.id, mine: false }],
      });
      expect((await visitPage()).statusCode).toBe(200);
      await command({ type: "work.release", workId });
      expect(evaluations()).toHaveLength(2);
      expect((await visitTown()).json().works).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: quiz.id, mine: false, venue: "arcade" }),
          expect.objectContaining({ id: workId, mine: false, venue: "bookstore" }),
        ]),
      );
      expect((await visitTown("?venue=bookstore")).json().works).toEqual([expect.objectContaining({ id: workId })]);
      expect((await visitStory()).body).toBe("やがて雨はやんだ。<em>文字</em>");
      await command({ type: "work.withdraw", workId });
      await command({ type: "work.withdraw", workId: quiz.id });
      expect((await visitPage()).statusCode).toBe(404);
      expect((await visitArcade()).json()).toEqual({ works: [] });
      expect((await visitTown()).json()).toEqual({ works: [] });
      expect((await visitStory()).statusCode).toBe(404);
      invalidReview = true;
      await command({ type: "project.start", recipeId: "quiz", homeId: (await office()).id, brief: "評の失敗も試す" });
      await vi.waitFor(async () => expect((await office()).works[0]?.id).not.toBe(quiz.id), { timeout: 6000 });
      const other = (await office()).works[0]!;
      await command({ type: "work.release", workId: other.id });
      await vi.waitFor(
        async () => {
          expect(
            await db.query("select 1 from market_reviews where work_id = $1 and finished_at is not null", [other.id]),
          ).toHaveLength(1);
        },
        { timeout: 6000 },
      );
      expect((await office()).works[0]).toMatchObject({ id: other.id, state: "released" });
      expect((await office()).works[0]?.review).toBeUndefined();
      expect((await visitTown()).json().works).toHaveLength(1);
      invalidReview = false;
      const priorReviews = evaluations().length;
      await command({
        type: "project.start",
        recipeId: "minigame",
        homeId: (await office()).id,
        brief: "温室の謎",
        expectedMilliEnergy: 3000,
      });
      await vi.waitFor(
        async () =>
          expect((await office()).works[0]).toMatchObject({
            recipeId: "minigame",
            state: "private",
            title: "真夜中の温室",
          }),
        { timeout: 6000 },
      );
      const game = (await office()).works[0]!;
      const openGame = (requestHeaders: typeof visitorHeaders = visitorHeaders) =>
        server.inject({ url: game.parts[0]?.url + "/page", headers: requestHeaders });
      expect((await openGame()).statusCode).toBe(404);
      expect((await openGame(headers)).body).toContain("手がかり");
      await command({ type: "work.release", workId: game.id });
      const publicGame = await openGame();
      expect(publicGame.statusCode).toBe(200);
      expect(publicGame.headers["content-security-policy"]).toContain("sandbox");
      expect((await visitTown("?venue=arcade")).json().works).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: game.id, recipeId: "minigame" })]),
      );
      await vi.waitFor(
        async () =>
          expect((await office()).works[0]?.review).toMatchObject({
            source: "model",
            notJudged: expect.arrayContaining(["実際の操作と見た目"]),
          }),
        { timeout: 6000 },
      );
      expect(evaluations()).toHaveLength(priorReviews + 1);
      const requestForGame = JSON.parse(String(evaluations().at(-1)?.[1]?.body));
      const material = JSON.parse(requestForGame.messages.at(-1).content);
      expect(material).toMatchObject({ recipe: "minigame", viewer: "page" });
      expect(material.excerpt).toContain("夜の霧が葉をぬらす");
      expect(material.excerpt).not.toContain("main:has");
      await command({ type: "work.withdraw", workId: game.id });
      await command({ type: "work.release", workId: game.id });
      expect(evaluations()).toHaveLength(priorReviews + 1);
    } finally {
      await app?.close();
      await db.close();
      await rm(root, { recursive: true });
    }
  },
  20_000,
);
