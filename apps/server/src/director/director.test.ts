import { fileURLToPath } from "node:url";
import {
  AgentId,
  ArtifactRef,
  EventEnvelope,
  FirstSessionFile,
  FrontId,
  HomeId,
  PersonalityId,
  Sprite,
  UserId,
  VoiceId,
  When,
} from "@aurora/contracts";
import { createLineRules, matchesSituation, unicodeLength } from "@aurora/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMigrations, runMigrations, type Migration } from "../db/migrate.ts";
import { createPgliteDb } from "../db/pglite.ts";
import type { Db } from "../db/types.ts";
import { createDeltaHub } from "../events/delta.ts";
import { createGateway } from "../gateway/index.ts";
import { createLedger } from "../ledger/index.ts";
import { createFakePorts } from "../providers/fakes.ts";
import { loadDirectorContent, type DirectorContent } from "./content.ts";
import { cueFromEvent } from "./events.ts";
import { connectDirectorGateway } from "./gateway.ts";
import { createDirector, type DirectorActor, type DirectorCue } from "./index.ts";

const userId = UserId.parse("aaaaaaaa-0000-4000-8000-000000000001");
const homeId = HomeId.parse("bbbbbbbb-0000-4000-8000-000000000001");
const id = (index: number) => `cccccccc-0000-4000-8000-${String(index).padStart(12, "0")}`;
const at = "2026-11-18T03:00:00.000Z";
const reply = (text: string, meta: Record<string, unknown> = {}) =>
  JSON.stringify({ userAct: "none", emotion: "neutral", intensity: 2, ...meta }) +
  "\n" +
  text +
  '\n---\n{"remember":[]}';

const normal = Sprite.parse({
  id: "normal",
  emotion: "neutral",
  intensity: 2,
  group: "base",
  outfit: "default",
  description: "通常",
  prompt: "neutral",
});
const actor: DirectorActor = {
  id: AgentId.parse("dddddddd-0000-4000-8000-000000000001"),
  prompt: {
    role: "oshi",
    name: "星",
    field: "物語",
    core: "穏やか",
    speech: "短く",
    firstPerson: "僕",
    callName: "あなた",
  },
  homeId,
  front: FrontId.parse("oshi"),
  sprites: [normal],
  field: "story",
  voiceId: VoiceId.parse("warm"),
  personality: PersonalityId.parse("straight"),
  identity: { gender: "male", firstPerson: { male: "僕", female: "私" } },
};

function cue(index: number, patch: Partial<DirectorCue> = {}): DirectorCue {
  return {
    id: id(index),
    userId,
    actor,
    visitId: "visit",
    activity: true,
    trigger: "visit",
    sceneKey: "welcome",
    situation: { at },
    prompt: { relationDirective: "作品を支えてくれる人。", timeOfDay: "昼", weekday: "水曜", gap: "1日", recipes: [] },
    ...patch,
  };
}

function withScripts(content: DirectorContent, lines: unknown[]) {
  const scripts = new Map(content.scripts);
  scripts.set("oshi", FirstSessionFile.parse({ ...scripts.get("oshi"), lines }));
  return { ...content, scripts };
}
const scripted = (id: string, text: string, extras: object = {}) => ({
  id,
  text,
  personality: "straight",
  scene: "intro",
  emotion: "neutral",
  ...extras,
});

describe("つくり手のふるまい", () => {
  let content: DirectorContent;
  let db: Db;
  let migrations: Migration[];

  beforeAll(async () => {
    content = await loadDirectorContent();
    db = await createPgliteDb();
    migrations = await loadMigrations(fileURLToPath(new URL("../../migrations/", import.meta.url)));
  });
  beforeEach(async () => {
    await db.exec("drop schema public cascade; create schema public;");
    await runMigrations(db, migrations);
  });
  afterAll(async () => {
    await db?.close();
  });

  it("28 全50条件を読み、新しい場面の条件をデータだけで足せる", () => {
    expect(content.situations.moments).toHaveLength(50);
    for (const moment of content.situations.moments) {
      expect(typeof matchesSituation(moment.when, { agentKey: actor.id, at })).toBe("boolean");
    }
    expect(() => When.parse({ someoneAddedAnUnknownCondition: true })).toThrow();
  });

  it("31 危機の文はそのまま差分で流し、本文を保存せず、その訪問の提案や特別な顔を止める", async () => {
    const delta = createDeltaHub();
    const collected: string[] = [];
    delta.subscribe(userId, ({ text }) => collected.push(text));
    const generate = vi.fn(async () => reply("画面には出ません。"));
    const inspect = vi.fn(async () => "crisis" as const);
    const director = createDirector({ db, content, delta, ai: { generate, inspect } });
    const result = await director.respond(cue(1, { talk: "試験の危機入力", trigger: "idle_talk" }));
    expect(result).toMatchObject({
      crisis: true,
      events: [],
      suppress: ["work", "special_faces", "notifications", "support"],
    });
    expect(result.crisisText).toBe(content.crisis);
    expect(collected.join("")).toBe(content.crisis);
    await director.respond(cue(2, { trigger: "work_completed", peak: true }));
    expect(generate).not.toHaveBeenCalled();
    expect(inspect).toHaveBeenCalledTimes(1);
    expect(await db.query("select seq from events")).toEqual([]);
    expect(await db.query("select state -> 'crises' as count from director_states")).toEqual([{ count: 1 }]);
    const next = await director.respond(cue(3, { visitId: "new", trigger: "visit" }));
    expect(next.crisis).toBe(false);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("32–33 一人称を見た目で選び、呼び方とつくり手の最新の名前を埋める", async () => {
    const data = withScripts(content, [scripted("straight_intro", "{call}、{i}は{self}です。")]);
    const generate = vi.fn(async () => "");
    const director = createDirector({
      db,
      content: data,
      ai: {
        async inspect() {
          return "allowed";
        },
        generate,
      },
    });
    const firstSession = { scene: "intro" };
    expect((await director.respond(cue(1, { firstSession }))).events).toMatchObject([{ text: "あなた、僕は星です。" }]);
    const renamed: DirectorActor = {
      ...actor,
      prompt: { ...actor.prompt, name: "雲", callName: "お客さん" },
      identity: { ...actor.identity, gender: "female" },
    };
    expect((await director.respond(cue(2, { actor: renamed, firstSession }))).events).toMatchObject([
      { text: "お客さん、私は雲です。" },
    ]);
    expect(generate).not.toHaveBeenCalled();
  });

  it("34–35 未置換と置換の結果が違反の台詞を落とし、安全な理由だけを記録する", async () => {
    const report = vi.fn();
    const data = withScripts(content, [
      scripted("straight_missing", "{call}、こんにちは。"),
      scripted("straight_banned", "今日は{self}の話です。"),
    ]);
    const suspect = { ...actor, prompt: { ...actor.prompt, name: "お金", callName: "" } };
    const director = createDirector({
      db,
      content: data,
      report,
      ai: {
        async inspect() {
          return "allowed";
        },
        async generate() {
          return "";
        },
      },
    });
    expect((await director.respond(cue(1, { actor: suspect, firstSession: { scene: "intro" } }))).events).toEqual([]);
    expect(report.mock.calls).toEqual([["script_missing_token"], ["script_banned"]]);
    expect(await db.query("select seq from events")).toEqual([]);
  });

  it("36–37 推しに合う得意分野と声を選び、巧や名前の入る台詞は文字だけ", async () => {
    const audio = ArtifactRef.parse({ id: id(9), kind: "audio", mime: "audio/ogg", url: "/audio" });
    const voice = vi.fn(async (_file: string) => audio);
    const data = withScripts(content, [
      scripted("straight_intro_song", "歌です。", { field: "song", voiced: true }),
      scripted("straight_intro_story", "話です。", { field: "story", voiced: true }),
      scripted("straight_intro_plain", "{self}です。"),
    ]);
    const director = createDirector({
      db,
      content: data,
      voice,
      ai: {
        async inspect() {
          return "allowed";
        },
        async generate() {
          return "";
        },
      },
    });
    const lines = (await director.respond(cue(1, { firstSession: { scene: "intro" } }))).events;
    expect(lines).toMatchObject([
      { text: "話です。", voice: audio },
      { text: "星です。", voice: undefined },
    ]);
    expect(voice.mock.calls).toEqual([["assets/voice/warm/oshi/straight_intro_story.ogg"]]);
    const staff = content.scripts.get("ceo")?.lines.filter((line) => line.personality === "craftsman") ?? [];
    expect(staff.length).toBeGreaterThan(0);
    const worker: DirectorActor = {
      ...actor,
      front: "ceo",
      personality: PersonalityId.parse("craftsman"),
      prompt: { ...actor.prompt, role: "staff" },
    };
    const next = await director.respond(cue(2, { actor: worker, firstSession: { scene: staff[0]?.scene ?? "" } }));
    expect(next.events.length).toBeGreaterThan(0);
    expect(next.events.every((event) => event.type === "agent.line" && event.voice === undefined)).toBe(true);
    expect(voice).toHaveBeenCalledTimes(1);
  });

  it("危機の判定と生成の原文を、実際の関門を通してもDB・保管先・出来事に残さない", async () => {
    const ports = createFakePorts();
    const providerText = vi.fn(async () => reply("試験用生成原文", { userAct: "crisis" }));
    ports.text.house = {
      async *stream() {
        yield { type: "done", text: await providerText(), usage: { costMicroUsd: 2 } };
      },
    };
    const put = vi.spyOn(ports.storage, "put");
    const appendOutcome = vi.fn(async () => {});
    const ledger = createLedger({ db, now: () => new Date(at), async appendWalletChanged() {} });
    const gateway = createGateway({
      db,
      ports,
      ledger,
      now: () => new Date(at),
      appendOutcome,
      quote: () => ({
        estimateMicroUsd: 100,
        reserveMilliEnergy: 0,
        userCapMicroUsd: 1000,
        globalCapMicroUsd: 1000,
        milliYenPerUsd: 150_000,
        markupPermille: 2500,
      }),
    });
    const director = createDirector({ db, content, ai: connectDirectorGateway(gateway, "fake") });
    const result = await director.respond(cue(1, { trigger: "idle_talk", talk: "試験用会話原文" }));
    expect(result.crisisText).toBe(content.crisis);
    expect(providerText).toHaveBeenCalledTimes(1);
    expect(put).not.toHaveBeenCalled();
    expect(appendOutcome).not.toHaveBeenCalled();
    expect(await db.query("select seq from events")).toEqual([]);
    const jobs = await db.query("select request, progress, result from generation_jobs");
    expect(jobs).toHaveLength(2);
    expect(JSON.stringify(jobs)).not.toMatch(/試験用[会生]/);
    expect(jobs).toMatchObject([
      { request: "", progress: {} },
      { request: "", progress: {} },
    ]);
  });

  it("実データの言葉の検査と作り直しを通して、承認済みの文字だけを配信する", async () => {
    const original = "お金をください。学生のころは。晴れです。";
    const generate = vi.fn(async (_id: UserId, _key: string, _prompt: string, _temperature: number) => reply(original));
    const delta = createDeltaHub();
    const frames: string[] = [];
    delta.subscribe(userId, ({ text }) => frames.push(text));
    const director = createDirector({
      db,
      content,
      delta,
      ai: {
        async inspect() {
          return "allowed";
        },
        generate,
      },
    });
    const context = cue(1);
    const [first, second] = await Promise.all([director.respond(context), director.respond(context)]);
    expect(first.events).toMatchObject([{ text: "晴れです。" }]);
    expect(second.status).toBe("duplicate");
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1]?.[2]).toContain(content.banned.regenerateHint);
    expect(generate.mock.calls.every(([, , prompt]) => unicodeLength(prompt) <= 3500)).toBe(true);
    expect(frames.join("")).toBe("晴れです。");
    expect(await db.query("select seq from events")).toEqual([{ seq: 1 }]);
    const rules = createLineRules(content.banned);
    expect(rules.check("街の人が買ってくれた。うまくいかないで困った。コインが300。", "secretary").banned).toBe(false);
  });

  it("本人の出来事のみを受け付け、差分には確定した台詞と同じ番号を使う", async () => {
    const root = cue(1, { nearby: true });
    const envelope = EventEnvelope.parse({
      id: root.id,
      at,
      v: 1,
      homeId,
      seq: 1,
      event: { type: "unlock.granted", primitives: ["code"] },
    });
    const from = cueFromEvent(envelope, root);
    expect(from?.trigger).toBe("thanks");
    expect(from?.completedSupport).toBe(true);
    expect(cueFromEvent({ ...envelope, homeId: HomeId.parse(id(5)) }, root)).toBeUndefined();
    const delta = createDeltaHub();
    const picture = vi.fn();
    const onDelta = vi.fn();
    delta.subscribe(userId, onDelta);
    const director = createDirector({
      db,
      content,
      delta,
      picture,
      ai: {
        async inspect() {
          return "allowed";
        },
        async generate() {
          return reply("できました。");
        },
      },
    });
    const response = from && (await director.respond(from));
    const line = response?.events[0];
    expect(line?.type).toBe("agent.line");
    if (line?.type === "agent.line") {
      expect(picture.mock.calls[0]?.[1]).toMatchObject({ lineId: line.lineId });
      expect(onDelta.mock.calls[0]?.[0]).toMatchObject({ lineId: line.lineId });
    }
  });
});
