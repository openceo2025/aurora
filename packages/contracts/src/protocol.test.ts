import { describe, expect, it } from "vitest";
import { Command, CommandEnvelope } from "./commands.ts";
import { Event, EventEnvelope } from "./events.ts";
import { AgentView } from "./world.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const build = {
  look: { kind: "catalogue", id: "f012" },
  personality: { kind: "catalogue", id: "curious" },
  voiceId: "v_bright",
  relationId: "first_fan",
  name: "セリ",
  field: "story",
};

describe("命令", () => {
  it("home.create は、組み合わせ（build）を受け取る", () => {
    expect(Command.safeParse({ type: "home.create", front: "oshi", build }).success).toBe(true);
  });

  it("前の形（leadPersonaId）の home.create は通らない", () => {
    expect(Command.safeParse({ type: "home.create", front: "oshi", leadPersonaId: "nao" }).success).toBe(false);
  });

  it("shop.hire は、組み合わせを受け取る。前の形（personaId）は通らない", () => {
    const { relationId: _relation, field: _field, ...staff } = build;
    expect(Command.safeParse({ type: "shop.hire", homeId: uuid(1), build: staff }).success).toBe(true);
    expect(Command.safeParse({ type: "shop.hire", homeId: uuid(1), personaId: "takumi" }).success).toBe(false);
  });

  it("agent.rename：前後の空白を取り、空と21字以上を落とす", () => {
    expect(Command.parse({ type: "agent.rename", agentId: uuid(2), name: " ナオ " })).toMatchObject({ name: "ナオ" });
    expect(Command.safeParse({ type: "agent.rename", agentId: uuid(2), name: "  " }).success).toBe(false);
    expect(Command.safeParse({ type: "agent.rename", agentId: uuid(2), name: "あ".repeat(21) }).success).toBe(false);
  });

  it("画面が届ける事実：作品を見終えた、共有した、作りかけを押した", () => {
    expect(Command.safeParse({ type: "work.report_viewed", workId: uuid(3) }).success).toBe(true);
    expect(Command.safeParse({ type: "work.report_shared", workId: uuid(3) }).success).toBe(true);
    expect(Command.safeParse({ type: "project.report_wip_tapped", projectId: uuid(4) }).success).toBe(true);
    expect(Command.safeParse({ type: "work.report_viewed", workId: "w1" }).success).toBe(false);
  });

  it("何もせず過ごした秒数は、1〜3600 の整数", () => {
    const base = { type: "home.report_idle", homeId: uuid(5) };
    expect(Command.safeParse({ ...base, seconds: 30 }).success).toBe(true);
    for (const seconds of [0, 3601, 1.5, -1]) expect(Command.safeParse({ ...base, seconds }).success).toBe(false);
  });

  it("封筒：冪等キーは UUID", () => {
    const command = { type: "talk", agentId: uuid(6), text: "こんにちは" };
    expect(CommandEnvelope.safeParse({ commandId: uuid(7), command }).success).toBe(true);
    expect(CommandEnvelope.safeParse({ commandId: "x", command }).success).toBe(false);
  });
});

describe("出来事", () => {
  const line = {
    type: "agent.line",
    agentId: uuid(10),
    lineId: uuid(11),
    text: "できた。聞いて",
    emotion: "smile",
    intensity: 2,
    spriteId: "smile_2",
  };

  it("agent.line は、感情・強さ・絵の番号を運ぶ", () => {
    const parsed = Event.parse({ ...line, gesture: "lean_forward" });
    expect(parsed).toMatchObject({ emotion: "smile", intensity: 2, spriteId: "smile_2", gesture: "lean_forward" });
  });

  it("前の形（expression）の agent.line は通らない", () => {
    const { emotion: _e, intensity: _i, spriteId: _s, ...rest } = line;
    expect(Event.safeParse({ ...rest, expression: "smile" }).success).toBe(false);
  });

  it("sprite.first_seen と agent.renamed", () => {
    expect(Event.safeParse({ type: "sprite.first_seen", agentId: uuid(10), spriteId: "close_pout" }).success).toBe(
      true,
    );
    expect(Event.safeParse({ type: "agent.renamed", agentId: uuid(10), name: "ナオ" }).success).toBe(true);
    expect(Event.safeParse({ type: "sprite.first_seen", agentId: uuid(10) }).success).toBe(false);
  });

  it("知らない種類の出来事は、この型では通らない（読む側が、読み飛ばす）", () => {
    expect(Event.safeParse({ type: "agent.teleported", agentId: uuid(10) }).success).toBe(false);
  });

  it("封筒：通し番号は 1 以上。版は 1", () => {
    const envelope = { id: uuid(20), seq: 1, v: 1, at: "2026-11-16T00:00:00.000Z", event: line };
    expect(EventEnvelope.safeParse(envelope).success).toBe(true);
    expect(EventEnvelope.safeParse({ ...envelope, seq: 0 }).success).toBe(false);
    expect(EventEnvelope.safeParse({ ...envelope, v: 2 }).success).toBe(false);
  });
});

describe("写し（AgentView）", () => {
  const agent = {
    id: uuid(30),
    role: "oshi",
    name: "ナオ",
    look: { kind: "catalogue", id: "m001" },
    personality: { kind: "catalogue", id: "straight" },
    agencyId: "house",
    callName: "あなた",
    activity: "idle",
    emotion: "neutral",
    intensity: 2,
    skills: ["text"],
    gallery: ["neutral_2", "smile_2"],
  };

  it("公式の人物でない、組み合わせで作ったつくり手を表せる", () => {
    const parsed = AgentView.parse({ ...agent, voiceId: "v_calm", relationId: "partner", spriteId: "neutral_2" });
    expect(parsed.personaId).toBeUndefined();
    expect(parsed.gallery).toEqual(["neutral_2", "smile_2"]);
  });

  it("持ち込みの見た目と口調を表せる", () => {
    const custom = {
      ...agent,
      look: { kind: "custom", id: uuid(31), manifestUrl: "/media/custom/abc/manifest.json" },
      personality: { kind: "custom", tone: "ゆっくり、やさしく話す。" },
    };
    expect(AgentView.safeParse(custom).success).toBe(true);
  });

  it("図鑑（gallery）がなければ通らない", () => {
    const { gallery: _gallery, ...without } = agent;
    expect(AgentView.safeParse(without).success).toBe(false);
  });

  it("絆（点と段）と実力を持てる", () => {
    const parsed = AgentView.parse({ ...agent, bond: { level: 3, points: 70 }, craft: { level: 1, points: 0 } });
    expect(parsed.bond).toEqual({ level: 3, points: 70 });
  });
});
