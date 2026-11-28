import { CreativeGenre, creativeGenres, WorldView } from "@aurora/contracts";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import { createFakeAuth } from "../auth/fake.ts";
import { loadConfig } from "../config.ts";
import { loadMigrations, runMigrations } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import { appendEvent } from "../events/store.ts";
import { createLedger } from "../ledger/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { localAtelier } from "./local-atelier.ts";
import { buildStoryRuntime } from "./story-runtime.ts";

it("二人と七ジャンルを分け、素材を使ったゲームを街と外へ別々に発表する", async () => {
  const db = await createPgliteDb();
  let app: Awaited<ReturnType<typeof buildStoryRuntime>> | undefined;
  try {
    await runMigrations(db, await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url))));
    const config = loadConfig({ NODE_ENV: "test", PUBLIC_ORIGIN: "http://localhost:5273" });
    const ports = createFakePorts();
    const atelier = localAtelier(ports.text.house);
    const stream = vi.fn(atelier.stream);
    ports.text.house = { stream };
    const users = [
      { id: randomUUID(), name: "H14", look: "h14" },
      { id: randomUUID(), name: "G12", look: "g12" },
    ];
    for (const user of users) {
      await db.query("insert into users (id,google_sub,display_name,created_at) values ($1,$2,$3,now())", [
        user.id,
        user.name,
        user.name,
      ]);
    }
    const server = (app = await buildStoryRuntime({
      config,
      db,
      ports,
      auth: createFakeAuth("test"),
      ledger: createLedger({
        db,
        appendWalletChanged: async (tx, userId, event) => {
          await appendEvent(tx, userId, new Date().toISOString(), event);
        },
      }),
      models: { text: "fake", image: "fake" },
      prices: { story: { standard: 2000 } },
      quote: () => ({
        estimateMicroUsd: 0,
        userCapMicroUsd: 1000,
        globalCapMicroUsd: 1000,
        reserveMilliEnergy: 0,
        milliYenPerUsd: 150000,
        markupPermille: 1000,
      }),
      welcomeEnergy: true,
      reviewMode: "local",
      worksOrigin: "https://works.example",
    }));
    const author = users[0]!;
    const visitor = users[1]!;
    const headers = (id: string) => ({ origin: config.publicOrigin, "x-dev-user": id });
    const call = (id: string, url: string) => server.inject({ url, headers: headers(id) });
    const command = (id: string, command: object) =>
      server.inject({
        method: "POST",
        url: "/api/command",
        headers: headers(id),
        payload: { commandId: randomUUID(), command },
      });
    const home = async (id: string) => WorldView.parse((await call(id, "/api/view")).json()).homes[0]!;
    for (const user of users) {
      const accept = await command(user.id, {
        type: "profile.accept",
        adult: true,
        consentVersion: config.consent.version,
      });
      expect(accept.json()).toMatchObject({ ok: true });
      expect(
        (
          await command(user.id, {
            type: "home.create",
            front: "oshi",
            build: {
              name: user.name,
              look: { kind: "catalogue", id: user.look },
              personality: { kind: "catalogue", id: "gentle" },
              voiceId: "unrecorded",
            },
          })
        ).json().ok,
      ).toBe(true);
      const room = await home(user.id);
      const intro = await call(user.id, "/api/homes/" + room.id + "/scene");
      expect(intro.json().scene.lines[1].text).toContain(user.look === "h14" ? "僕はAI" : "私はAI");
      expect(intro.body).not.toContain("書店");
      expect(room.recipes).toEqual(expect.arrayContaining(["adv_story", "adv_game", "adv_web"]));
    }
    expect(CreativeGenre.options.map((genre) => creativeGenres[genre].label)).toEqual([
      "物語",
      "マンガ",
      "絵本",
      "映像",
      "アニメ",
      "ゲーム",
      "Web・アプリ",
    ]);
    const room = await home(author.id);
    const brief = "銀色のホイッスル";
    const start = { type: "project.start", homeId: room.id, recipeId: "adv_game", brief, expectedMilliEnergy: 2000 };
    expect((await command(author.id, start)).json().ok).toBe(true);
    expect((await command(author.id, start)).json().ok).toBe(false);
    await vi.waitFor(async () => expect((await home(author.id)).works[0]?.state).toBe("private"), { timeout: 7000 });
    const studio = await home(author.id);
    const work = studio.works[0]!;
    const outline = studio.projects[0]?.steps.find(({ preview }) => preview?.kind === "json")?.preview;
    expect(outline).toBeDefined();
    const preview = await call(author.id, outline!.url);
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({ contribution: expect.stringContaining(brief) });
    expect((await call(visitor.id, outline!.url)).statusCode).toBe(404);
    expect((await server.inject({ url: outline!.url, headers: { "x-dev-user": "invalid" } })).statusCode).toBe(401);
    expect(
      stream.mock.calls.some(
        ([input]) =>
          input.system.includes("舞台裏の進行であり") &&
          input.system.includes("ジャンルは「ゲーム」") &&
          input.system.includes("H14") &&
          !input.system.includes(brief) &&
          JSON.stringify(input.messages).includes(brief),
      ),
    ).toBe(true);
    const page = work.parts[0]!.url;
    const publicPage = () => server.inject({ url: "/works/" + work.id, headers: { host: "works.example" } });
    const publish = { type: "work.publish_external", workId: work.id };
    expect((await call(author.id, page)).body).toContain(brief + "の札");
    expect((await call(visitor.id, page)).statusCode).toBe(404);
    expect((await command(author.id, publish)).json().ok).toBe(false);

    expect((await command(author.id, { type: "work.release", workId: work.id })).json().ok).toBe(true);
    expect((await publicPage()).statusCode).toBe(404);
    expect((await call(visitor.id, page)).statusCode).toBe(200);
    await vi.waitFor(
      async () => {
        expect((await home(author.id)).works[0]?.review?.source).toBe("local");
      },
      { timeout: 7000 },
    );
    expect((await call(visitor.id, "/api/town/works?venue=arcade")).json().works[0]?.id).toBe(work.id);
    expect((await command(visitor.id, publish)).json().ok).toBe(false);
    expect((await command(author.id, publish)).json().ok).toBe(true);
    expect((await command(author.id, publish)).json().ok).toBe(true);
    const publicResponse = await publicPage();
    expect(publicResponse.statusCode).toBe(200);
    expect(publicResponse.headers["content-security-policy"]).toContain("sandbox");
    expect(publicResponse.body).toContain(brief);
    expect((await command(author.id, { type: "work.withdraw", workId: work.id })).json().ok).toBe(true);
    expect((await publicPage()).statusCode).toBe(404);
  } finally {
    await app?.close();
    await db.close();
  }
}, 20000);
