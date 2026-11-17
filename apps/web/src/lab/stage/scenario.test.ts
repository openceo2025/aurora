import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoSession } from "./scenario.ts";
import { demoActors } from "../../stage/placeholder-art.ts";
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
describe("最初の作品の偽の処理", () => {
  it("端末が遅れても複数の通知を同じ処理に詰め込まない", () => {
    vi.useFakeTimers();
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    const source = new DemoSession(demoActors[1]!.id);
    source.activate();
    source.start();
    clock.mockReturnValue(1000);
    vi.advanceTimersByTime(30);
    expect(source.director.getSnapshot().seq).toBe(2);
    clock.mockReturnValue(1030);
    vi.advanceTimersByTime(30);
    expect(source.director.getSnapshot().seq).toBe(3);
    source.pause();
  });
  it("録り置きの準備では流さず、開始後に順に届け、二重開始しない", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date", "performance"] });
    const source = new DemoSession(demoActors[1]!.id);
    expect(source.director.getSnapshot().seq).toBe(0);
    source.activate();
    source.start();
    source.start();
    expect(source.director.getSnapshot().seq).toBe(1);
    vi.advanceTimersByTime(100);
    expect(source.director.getSnapshot().seq).toBe(4);
    expect(source.director.getSnapshot().pendingCount).toBe(3);
    source.pause();
  });
  it("途中経過から完成・発表・AI住民の三つの反応まで届く", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date", "performance"] });
    const source = new DemoSession(demoActors[1]!.id, "窓の{向こう}", "working");
    source.activate();
    vi.advanceTimersByTime(1500);
    expect(source.director.getSnapshot().preview).toBeTruthy();
    expect(source.director.getSnapshot().step?.ratio).toBe(0.25);
    vi.advanceTimersByTime(7000);
    expect(source.director.getSnapshot().work?.title).toBe("雨あがりの、つづき");
    const url = source.director.getSnapshot().work?.parts[0]?.url ?? "";
    expect(decodeURIComponent(url)).toContain("窓の{向こう}");
    source.publish();
    vi.advanceTimersByTime(5000);
    expect(source.director.getSnapshot().released).toBe(true);
    expect(source.director.getSnapshot().reactions).toHaveLength(3);
    expect(source.director.getSnapshot().reactions.every((r) => r.from === "resident")).toBe(true);
    expect(source.director.getSnapshot().wallet?.coins).toBe(3);
    source.pause();
  });
  it("返事がなくても、偽の処理側が期限で決め、舞台は判断しない", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date", "performance"] });
    const source = new DemoSession(demoActors[1]!.id, undefined, "choice");
    source.activate();
    expect(source.director.getSnapshot().question).toBeTruthy();
    vi.advanceTimersByTime(31000);
    expect(source.phase).toBe("working");
    expect(source.director.getSnapshot().question).toBeUndefined();
    source.pause();
  });
});
