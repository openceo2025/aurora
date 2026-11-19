import { EventEnvelope } from "@aurora/contracts";
import { describe, expect, it, vi } from "vitest";
import { StageDirector } from "./director.ts";
const uid = (family: number, n = 1) => `${family}0000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const actor = uid(1),
  project = uid(5),
  home = uid(6),
  questionId = uid(7);
const packet = (seq: number, event: unknown) =>
  EventEnvelope.parse({ id: uid(2, seq), seq, v: 1, at: "2026-11-17T00:00:00.000Z", homeId: home, event });
const line = (seq: number, text: string, spriteId = "neutral_2") =>
  packet(seq, {
    type: "agent.line",
    agentId: actor,
    lineId: uid(3, seq),
    text,
    emotion: "neutral",
    intensity: 2,
    spriteId,
  });
const question = () => ({
  id: questionId,
  projectId: project,
  agentId: actor,
  prompt: "どちらが好き？",
  options: [
    { id: "a", label: "朝" },
    { id: "b", label: "夜" },
  ],
  recommended: "a",
  expiresAt: "2026-11-17T00:05:00.000Z",
});

describe("舞台の進行役", () => {
  it("台詞は一つずつ、再送は一度だけ出す", () => {
    const director = new StageDirector(actor);
    const first = line(1, "はじめまして"),
      second = line(2, "続きです", "joy_2");
    director.accept(first);
    director.accept(second);
    director.accept(first);
    director.accept(second);
    expect(director.getSnapshot().line?.text).toBe("はじめまして");
    expect(director.getSnapshot().history).toHaveLength(1);
    expect(director.getSnapshot().upcoming.map((x) => x.text)).toEqual(["続きです"]);
    director.next();
    expect(director.getSnapshot().line?.text).toBe("続きです");
    expect(director.getSnapshot().history).toHaveLength(2);
  });
  it("逆順を保留し、欠けた出来事が来ると通し番号の順に進む", () => {
    const gap = vi.fn(),
      director = new StageDirector(actor, { onGap: gap });
    director.accept(line(3, "三番目"));
    director.accept(line(2, "二番目"));
    expect(director.getSnapshot().line).toBeUndefined();
    expect(gap).toHaveBeenCalledExactlyOnceWith(0);
    director.accept(line(1, "一番目"));
    expect(director.getSnapshot().seq).toBe(3);
    expect(director.getSnapshot().line?.text).toBe("一番目");
    director.next();
    expect(director.getSnapshot().line?.text).toBe("二番目");
    director.next();
    expect(director.getSnapshot().line?.text).toBe("三番目");
  });
  it("知らない種類は読み飛ばし、次の通し番号を止めない", () => {
    const director = new StageDirector(actor);
    director.accept({ ...line(1, "unused"), event: { type: "future.event", extra: "新しい形" } });
    director.accept(line(2, "表示する"));
    expect(director.getSnapshot().seq).toBe(2);
    expect(director.getSnapshot().line?.text).toBe("表示する");
    expect(director.getSnapshot().diagnostics.at(-1)?.code).toBe("unknown_event");
  });
  it("既知だが壊れた出来事は消費せず、再取得を求める", () => {
    const gap = vi.fn(),
      director = new StageDirector(actor, { onGap: gap });
    director.accept({ ...line(1, "unused"), event: { type: "agent.line", text: 42 } });
    director.accept(line(2, "次"));
    expect(director.getSnapshot().seq).toBe(0);
    expect(director.getSnapshot().line).toBeUndefined();
    expect(gap).toHaveBeenCalledWith(0);
    director.accept(line(1, "直った"));
    expect(director.getSnapshot().seq).toBe(2);
    expect(director.getSnapshot().line?.text).toBe("直った");
  });
  it("未回答の質問を飛び越さず、選んだ瞬間に待機状態になり二度送れない", () => {
    const director = new StageDirector(actor);
    director.accept(line(1, "好みを聞かせて"));
    director.accept(packet(2, { type: "question.asked", question: question() }));
    director.accept(line(3, "返事です", "joy_2"));
    director.next();
    expect(director.getSnapshot().question?.id).toBe(questionId);
    expect(director.choose("invalid")).toBe(false);
    expect(director.choose("auto")).toBe(true);
    expect(director.choose("b")).toBe(false);
    director.next();
    expect(director.getSnapshot().question).toBeTruthy();
    director.accept(packet(4, { type: "question.resolved", questionId, optionId: "a", by: "agent" }));
    expect(director.getSnapshot().question).toBeUndefined();
    expect(director.getSnapshot().line?.text).toBe("返事です");
  });
  it("表示前に解決済みになった質問は後から尋ねない", () => {
    const director = new StageDirector(actor);
    director.accept(line(1, "話の途中"));
    director.accept(packet(2, { type: "question.asked", question: question() }));
    director.accept(packet(3, { type: "question.resolved", questionId, optionId: "a", by: "agent" }));
    expect(director.getSnapshot().pendingCount).toBe(0);
    director.next();
    expect(director.getSnapshot().question).toBeUndefined();
  });
  it("途中経過と失敗は実際に届いた値をそのまま保持する", () => {
    const director = new StageDirector(actor);
    const preview = { id: uid(8), kind: "text", mime: "text/plain", url: "data:text/plain,real-preview" };
    director.accept(packet(1, { type: "step.started", projectId: project, stepId: "write", label: "最初の一行" }));
    director.accept(packet(2, { type: "step.progress", projectId: project, stepId: "write", ratio: 0.35, preview }));
    expect(director.getSnapshot().preview).toEqual(preview);
    expect(director.getSnapshot().step?.ratio).toBe(0.35);
    director.accept(packet(3, { type: "step.failed", projectId: project, stepId: "write", willRetry: true }));
    expect(director.getSnapshot().step?.status).toBe("failed");
    expect(director.getSnapshot().history).toHaveLength(0);
  });
  it("同じ顔が三度届いても勝手に選び直さず、記録する", () => {
    const director = new StageDirector(actor);
    director.accept(line(1, "一"));
    director.accept(line(2, "二"));
    director.accept(line(3, "三"));
    director.next();
    director.next();
    expect(director.getSnapshot().line?.spriteId).toBe("neutral_2");
    expect(director.getSnapshot().diagnostics.at(-1)?.code).toBe("repeated_sprite");
  });
  it("別の拠点は表示せず、全体の通し番号だけ進める", () => {
    const director = new StageDirector(actor, { homeId: home });
    director.accept({ ...line(1, "別の部屋"), homeId: uid(6, 2) });
    director.accept(line(2, "この部屋"));
    expect(director.getSnapshot().history.map((x) => x.text)).toEqual(["この部屋"]);
    expect(director.getSnapshot().seq).toBe(2);
  });
  it("残高は出来事の値を表示用に写すだけで増やさない", () => {
    const director = new StageDirector(actor);
    director.accept(packet(1, { type: "wallet.changed", milliEnergy: 12345, coins: 3, reason: "届いた反応" }));
    expect(director.getSnapshot().wallet).toEqual({ milliEnergy: 12345, coins: 3 });
  });
});
