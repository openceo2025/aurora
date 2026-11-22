import { act, fireEvent, render, screen } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { EventEnvelope } from "@aurora/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Stage } from "./Stage.tsx";
import { StageDirector } from "./director.ts";
import { demoActors } from "./placeholder-art.ts";
import { VoicePlayer, type VoiceAudio } from "./voice.ts";
import { BottomSheet } from "../ui/index.ts";
const actor = demoActors[1]!;
const uid = (family: number, n: number) => `${family}0000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const packet = (seq: number, event: unknown) =>
  EventEnvelope.parse({ id: uid(2, seq), seq, v: 1, at: "2026-11-17T00:00:00Z", event });
const line = (seq: number, text: string, spriteId = "neutral_2", voice?: string) =>
  packet(seq, {
    type: "agent.line",
    agentId: actor.id,
    lineId: uid(3, seq),
    text,
    spriteId,
    emotion: "neutral",
    intensity: 2,
    ...(voice ? { voice: { id: uid(9, seq), kind: "audio", mime: "audio/ogg", url: voice } } : {}),
  });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function setup(director: StageDirector, connected = true, launch = false) {
  const clips = new Map<string, VoiceAudio>();
  const voice = new VoicePlayer((url) => {
    const audio: VoiceAudio = {
      src: url,
      preload: "none",
      volume: 1,
      muted: false,
      currentTime: 0,
      onended: null,
      play: vi.fn(async () => {}),
      pause: vi.fn(),
      load: vi.fn(),
    };
    clips.set(url, audio);
    return audio;
  });
  const images = { load: vi.fn(async (url: string) => url), preload: vi.fn() };
  function View() {
    const state = useSyncExternalStore(director.subscribe, director.getSnapshot);
    return (
      <Stage
        state={state}
        actors={launch ? demoActors.map((person) => ({ ...person, blink: false })) : demoActors}
        background="room.svg"
        onNext={director.next}
        onAnswer={(id, option) => {
          if (id) director.choose(option);
        }}
        onDiagnostic={director.record}
        imageLoader={images}
        voicePlayer={voice}
        connected={connected}
      >
        {launch && (
          <BottomSheet title="物語に入れる言葉" open onClose={() => undefined}>
            <input aria-label="題材" />
          </BottomSheet>
        )}
      </Stage>
    );
  }
  return { ...render(<View />), clips, voice, images };
}
describe("舞台の表示と操作", () => {
  it("通常の立ち絵を保ち、入力の層も舞台と同じ配色を受け取る", async () => {
    const director = new StageDirector(actor.id);
    director.accept(line(1, "いつもの顔"));
    const view = setup(director, true, true);
    await act(async () => {});
    expect(view.container.querySelector(".adv-character-current")).toBeTruthy();
    expect(view.container.querySelector(".adv-blink")).toBeNull();
    expect(
      screen.getByRole("dialog", { name: "物語に入れる言葉" }).closest('.ui-screen[data-theme="oshi"]'),
    ).toBeTruthy();
  });
  it("前の絵は混ぜ終わったら外し、続く切り替えでも混ぜ直す", async () => {
    vi.useFakeTimers();
    const director = new StageDirector(actor.id);
    director.accept(line(1, "一枚目", "neutral_2"));
    director.accept(line(2, "二枚目", "joy_2"));
    director.accept(line(3, "三枚目", "thinking_2"));
    const view = setup(director);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      director.next();
      await Promise.resolve();
    });
    const previous = view.container.querySelector(".adv-character-previous");
    expect(previous).toBeTruthy();
    await act(async () => {
      director.next();
      await Promise.resolve();
    });
    expect(view.container.querySelector(".adv-character-previous")).not.toBe(previous);
    await act(async () => {
      vi.advanceTimersByTime(121);
    });
    expect(view.container.querySelector(".adv-character-previous")).toBeNull();
  });
  it("動きを減らすと前の透明な立ち絵を重ねず、現在の一枚だけを出す", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    const director = new StageDirector(actor.id);
    director.accept(line(1, "一枚目"));
    director.accept(line(2, "二枚目", "joy_2"));
    const view = setup(director);
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      director.next();
      await Promise.resolve();
    });
    expect(view.container.querySelector(".adv-character-current")?.getAttribute("data-sprite-id")).toBe("joy_2");
    expect(view.container.querySelector(".adv-character-previous")).toBeNull();
  });
  it("一押しは全文、二押しで次の台詞に進む", async () => {
    vi.useFakeTimers();
    const director = new StageDirector(actor.id);
    director.accept(line(1, "一字ずつ、景色が見えてくるように書いています。"));
    director.accept(line(2, "次の台詞です。", "joy_2"));
    const view = setup(director);
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.container.querySelector(".ui-dialogue-text > span[aria-hidden='true']")?.textContent).not.toContain(
      "一字ずつ",
    );
    fireEvent.click(screen.getByRole("button", { name: "全文を出す" }));
    expect(view.container.querySelector(".ui-dialogue-text > span[aria-hidden='true']")?.textContent).toContain(
      "一字ずつ、景色が見えてくるように書いています。",
    );
    expect(director.getSnapshot().line?.text).toContain("一字ずつ");
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(director.getSnapshot().line?.text).toBe("次の台詞です。");
    expect(view.container.querySelector("[data-sprite-id]")?.getAttribute("data-sprite-id")).toBe("joy_2");
  });
  it("持っていない絵は普通の絵へ戻し、その番号を記録する", async () => {
    const director = new StageDirector(actor.id);
    director.accept(line(1, "絵の確認", "unknown_sprite"));
    const view = setup(director);
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.container.querySelector("[data-sprite-id]")?.getAttribute("data-sprite-id")).toBe("neutral_2");
    expect(
      director.getSnapshot().diagnostics.some((d) => d.code === "missing_sprite" && d.detail === "unknown_sprite"),
    ).toBe(true);
  });
  it("選択の返事が来る前に立ち絵が反応し、連打を止める", async () => {
    const director = new StageDirector(actor.id);
    director.accept(
      packet(1, {
        type: "question.asked",
        question: {
          id: uid(7, 1),
          projectId: uid(5, 1),
          agentId: actor.id,
          prompt: "どちらが好き？",
          options: [
            { id: "a", label: "朝" },
            { id: "b", label: "夜" },
          ],
          recommended: "a",
          expiresAt: "2026-11-17T00:05:00Z",
        },
      }),
    );
    const view = setup(director);
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: /おまかせ/ }));
    expect(view.container.querySelector(".adv-character-react")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: /朝/ }).disabled).toBe(true);
    expect(director.getSnapshot().selectedOption).toBe("auto");
    expect(screen.getByRole("status").textContent).toContain("返事を待っています");
  });
  it("次へ進んだ瞬間に前の声を止め、新しい声は一度だけ鳴る", async () => {
    vi.useFakeTimers();
    const director = new StageDirector(actor.id);
    director.accept(line(1, "声の一番目です。", "neutral_2", "one.ogg"));
    director.accept(line(2, "声の二番目です。", "joy_2", "two.ogg"));
    const view = setup(director);
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.clips.get("one.ogg")?.play).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "全文を出す" }));
    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(view.clips.get("one.ogg")?.pause).toHaveBeenCalled();
    await act(async () => {
      await Promise.resolve();
    });
    expect(view.clips.get("two.ogg")?.play).toHaveBeenCalledTimes(1);
    expect(view.clips.get("one.ogg")?.play).toHaveBeenCalledTimes(1);
  });
  it("声の設定が再生中の消音と音量に届く", async () => {
    const director = new StageDirector(actor.id);
    director.accept(line(1, "音量の確認です。", "neutral_2", "voice.ogg"));
    const view = setup(director);
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "声の設定" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "声を消す" }));
    fireEvent.change(screen.getByRole("slider", { name: "声の音量" }), { target: { value: "0.2" } });
    expect(view.clips.get("voice.ogg")?.muted).toBe(true);
    expect(view.clips.get("voice.ogg")?.volume).toBe(0.2);
  });
  it("通信が切れても舞台と台詞を残す", async () => {
    const director = new StageDirector(actor.id);
    director.accept(line(1, "ここまでの言葉は残ります。"));
    const view = setup(director, false);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole("alert").textContent).toContain("接続を待っています");
    expect(view.container.querySelector("[data-sprite-id]")).toBeTruthy();
    expect(screen.getByText("ここまでの言葉は残ります。")).toBeTruthy();
  });
});
