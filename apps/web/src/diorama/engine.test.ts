import { describe, expect, it, vi } from "vitest";
import { Activity, EventEnvelope } from "@aurora/contracts";
import { OfficeEngine } from "./engine.ts";
import { ACTIVITY_STATION, canWander, OfficeDefinition } from "./map.ts";
import office from "./assets/office.json";
import { findPath } from "./pathfinding.ts";
import { demoImage, demoPeople, OfficeDemo } from "../lab/office/scenario.ts";
const map = OfficeDefinition.parse(office);
const packet = (seq: number, event: unknown) => ({
  id: `20000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
  seq,
  v: 1,
  at: "2026-11-17T00:00:00Z",
  event,
});
const actorId = demoPeople[0]!.id;
const create = (initialCount = 6) => new OfficeEngine(map, demoPeople, { initialCount });
describe("箱庭の入力と動き", () => {
  it("全種類の持ち場があり、分身から到達できる", () => {
    const engine = create();
    for (const station of map.stations) expect(findPath(engine.grid, map.avatar, station), station.id).not.toBeNull();
    expect(() => OfficeDefinition.parse({ ...office, floor: ["#"] })).toThrow();
  });
  it("Activityを漏らさず、待機三種だけが散歩できる", () => {
    expect(Object.keys(ACTIVITY_STATION).sort()).toEqual([...Activity.options].sort());
    expect(ACTIVITY_STATION).toMatchObject({
      writing: "desk",
      coding: "desk",
      drawing: "art",
      composing: "booth",
      recording: "recording",
      editing: "editing",
      meeting: "meeting",
      reviewing: "desk",
      thinking: "desk",
      celebrating: "entry",
      troubled: null,
      talking: null,
    });
    expect(Activity.options.filter(canWander)).toEqual(["idle", "waiting", "resting"]);
  });
  it("出来事の順番と重複を守り、5秒で一行を消す", () => {
    const engine = create();
    engine.accept(packet(2, { type: "agent.activity", agentId: actorId, activity: "drawing", note: "本当の下絵" }), 10);
    expect(engine.getActor(actorId)?.activity).toBe("idle");
    const first = packet(1, { type: "agent.activity", agentId: actorId, activity: "writing", note: "文章" });
    engine.accept(first, 20);
    engine.accept(first, 30);
    expect(engine.getSnapshot().seq).toBe(2);
    expect(engine.getActor(actorId)?.activity).toBe("drawing");
    expect(engine.getActor(actorId)?.stationId).toMatch(/^art/);
    engine.tick(5019);
    expect(engine.getActor(actorId)?.note).toBe("本当の下絵");
    engine.tick(5020);
    expect(engine.getActor(actorId)?.note).toBe("");
  });
  it("知らない種類は進め、既知の壊れた種類は再同期を頼む", () => {
    const onGap = vi.fn(),
      engine = new OfficeEngine(map, demoPeople, { onGap });
    engine.accept(packet(1, { type: "future.kind" }), 0);
    expect(engine.getSnapshot().seq).toBe(1);
    engine.accept(packet(2, { type: "agent.activity", activity: "drawing" }), 0);
    expect(engine.getSnapshot().seq).toBe(1);
    expect(onGap).toHaveBeenCalledWith(1);
  });
  it("作業中は散歩せず、目的地で作業を続ける", () => {
    const engine = create();
    engine.accept(packet(1, { type: "agent.activity", agentId: actorId, activity: "writing" }), 0);
    for (let now = 0; now <= 20000; now += 16) engine.tick(now);
    const actor = engine.getActor(actorId)!;
    expect(actor.mode).toBe("working");
    expect(map.stations.find((s) => s.id === actor.stationId)?.kind).toBe("desk");
    expect(actor.activity).toBe("writing");
  });
  it("失敗は割り当てられた人だけを困らせ、自動成功させない", () => {
    const engine = create();
    engine.accept(
      packet(1, {
        type: "step.started",
        projectId: "50000000-0000-4000-8000-000000000001",
        stepId: "draw",
        agentId: actorId,
        label: "描く",
      }),
      0,
    );
    engine.accept(
      packet(2, {
        type: "step.failed",
        projectId: "50000000-0000-4000-8000-000000000001",
        stepId: "draw",
        willRetry: true,
      }),
      0,
    );
    engine.tick(40000);
    expect(engine.getActor(actorId)?.effect).toBe("worry");
    expect(engine.getActor(demoPeople[1]!.id)?.effect).toBe("none");
  });
  it("途中経過は届いた物だけを渡す", () => {
    const engine = create();
    engine.accept(
      packet(1, {
        type: "step.progress",
        projectId: "50000000-0000-4000-8000-000000000001",
        stepId: "draw",
        ratio: 0.35,
        preview: demoImage,
      }),
      0,
    );
    expect(engine.getSnapshot().preview?.artifact.url).toBe(demoImage.url);
    expect(engine.getSnapshot().preview?.ratio).toBe(0.35);
  });
  it("隣に到着してから一度だけ話しかける", () => {
    const onTalk = vi.fn(),
      engine = new OfficeEngine(map, demoPeople, { onTalk });
    engine.accept(packet(1, { type: "agent.activity", agentId: actorId, activity: "talking" }), 0);
    expect(engine.talkTo(actorId, 0)).toBe(true);
    expect(onTalk).not.toHaveBeenCalled();
    for (let now = 0; now < 30000; now += 16) engine.tick(now);
    expect(onTalk).toHaveBeenCalledExactlyOnceWith(actorId);
    expect(
      Math.hypot(engine.avatar.x - engine.getActor(actorId)!.x, engine.avatar.y - engine.getActor(actorId)!.y),
    ).toBeLessThanOrEqual(48);
  });
  it("2回押しのキャンセルでは話しかけない", () => {
    const onTalk = vi.fn(),
      engine = new OfficeEngine(map, demoPeople, { onTalk });
    engine.talkTo(actorId, 0);
    engine.cancelTalk();
    for (let now = 0; now < 20000; now += 16) engine.tick(now);
    expect(onTalk).not.toHaveBeenCalled();
  });
  it("試しの6人の仕事が完成し、作った人が集合して完成音の口を呼ぶ", () => {
    vi.useFakeTimers();
    const onSound = vi.fn(),
      demo = new OfficeDemo(vi.fn(), onSound);
    demo.activate();
    demo.start();
    expect(demo.engine.actors.filter((a) => a.activity !== "idle")).toHaveLength(6);
    demo.addPeople();
    expect(demo.engine.getSnapshot().activeCount).toBe(20);
    vi.advanceTimersByTime(16100);
    expect(demo.engine.getSnapshot().work?.agentIds).toHaveLength(6);
    expect(demo.engine.getActor(actorId)?.effect).toBe("cheer");
    expect(onSound).toHaveBeenCalledExactlyOnceWith("complete");
    demo.start();
    expect(demo.engine.getSnapshot().work).toBeUndefined();
    expect(demo.engine.getSnapshot().preview).toBeUndefined();
    demo.pause();
    vi.useRealTimers();
  });
  it("壊れた封筒を試験で見逃さない", () => {
    expect(() =>
      EventEnvelope.parse(
        packet(1, {
          type: "step.started",
          projectId: "50000000-0000-4000-8000-000000000001",
          stepId: "wrong-id",
          label: "仕事",
        }),
      ),
    ).toThrow();
  });
});
