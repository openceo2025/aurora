import { describe, expect, it, vi } from "vitest";
import { VoicePlayer } from "./voice.ts";
function fixture() {
  const clips = new Map<string, HTMLAudioElement>();
  const factory = (url: string) => {
    const audio = document.createElement("audio");
    audio.src = url;
    Object.defineProperties(audio, {
      play: { value: vi.fn(async () => {}), configurable: true },
      pause: { value: vi.fn(), configurable: true },
      load: { value: vi.fn(), configurable: true },
    });
    clips.set(url, audio);
    return audio;
  };
  return { clips, player: new VoicePlayer(factory) };
}
describe("台詞の声", () => {
  it("声を先読みし、台詞の頭で鳴らし、次へ行くと前を止める", async () => {
    const { clips, player } = fixture();
    player.preload(["one.ogg", "two.ogg"]);
    expect(clips.get("one.ogg")?.play).not.toHaveBeenCalled();
    player.start("one.ogg");
    await Promise.resolve();
    expect(player.getSnapshot()).toBe("playing");
    player.start("two.ogg");
    expect(clips.get("one.ogg")?.pause).toHaveBeenCalled();
    expect(clips.get("one.ogg")?.currentTime).toBe(0);
    await Promise.resolve();
    expect(player.getSnapshot()).toBe("playing");
    clips.get("two.ogg")?.dispatchEvent(new Event("ended"));
    expect(player.getSnapshot()).toBe("ended");
    player.dispose();
  });
  it("古いplayが遅れて完了しても、新しい台詞を再生し直さない", async () => {
    const { clips, player } = fixture();
    player.preload(["old.ogg"]);
    let resolveOld = () => {};
    Object.defineProperty(clips.get("old.ogg"), "play", {
      value: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveOld = resolve;
          }),
      ),
      configurable: true,
    });
    player.start("old.ogg");
    player.stop();
    resolveOld();
    await Promise.resolve();
    expect(player.getSnapshot()).toBe("idle");
    player.dispose();
  });
  it("自動再生が拒否されたら、同じ音声を押して再開できる", async () => {
    const { clips, player } = fixture();
    player.preload(["voice.ogg"]);
    const play = vi.fn().mockRejectedValueOnce(new Error("NotAllowedError")).mockResolvedValue(undefined);
    Object.defineProperty(clips.get("voice.ogg"), "play", { value: play, configurable: true });
    player.start("voice.ogg");
    await Promise.resolve();
    await Promise.resolve();
    expect(player.getSnapshot()).toBe("blocked");
    player.resume();
    await Promise.resolve();
    expect(player.getSnapshot()).toBe("playing");
    expect(play).toHaveBeenCalledTimes(2);
    player.dispose();
  });
  it("音量・消音を現在と次の声へ適用し、先読みは現在を含め4つ以内", async () => {
    const { clips, player } = fixture();
    player.preload(["a", "b", "c", "ignored"]);
    expect(clips.size).toBe(3);
    player.start("a");
    player.setOptions(2, true);
    expect(clips.get("a")?.volume).toBe(1);
    expect(clips.get("a")?.muted).toBe(true);
    player.preload(["d", "e", "f"]);
    expect([...clips.values()].filter((audio) => audio.getAttribute("src"))).toHaveLength(4);
    expect(clips.get("a")?.getAttribute("src")).toBe("a");
    player.start("d");
    expect(clips.get("d")?.muted).toBe(true);
    await Promise.resolve();
    player.dispose();
    expect([...clips.values()].every((audio) => audio.getAttribute("src") === "")).toBe(true);
  });
});
