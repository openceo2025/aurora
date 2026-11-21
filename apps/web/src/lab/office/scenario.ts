import { EventEnvelope, ArtifactRef, type Activity, type Event } from "@aurora/contracts";
import type { z } from "zod";
import { defaultOffice } from "../../diorama/data.ts";
import { OfficeAgent, OfficeEngine, type OfficeSound } from "../../diorama/engine.ts";
import { launchCast } from "../launch-cast.ts";
type RawEvent = z.input<typeof Event>;
const uuid = (family: number, n: number) => `${family}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const seats = defaultOffice.stations.filter((station) => station.kind === "desk");
const order = [1, 2, 3, 5, 6, 7, 0, 4, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
export const demoPeople = Array.from({ length: 20 }, (_, i) =>
  OfficeAgent.parse({
    id: launchCast[i]?.agentId ?? uuid(1, i + 1),
    name: launchCast[i]?.label ?? ["直", "花", "律", "湊", "紬", "澄香"][i] ?? `つくり手${i + 1}`,
    art: `agent_${String(i).padStart(2, "0")}`,
    tile: seats[order[i]!],
  }),
);
const textUrl = (text: string) => `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
const sketch = (complete: boolean) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320"><rect width="480" height="320" fill="#e9eee4"/><circle cx="342" cy="88" r="38" fill="#ebbd8c"/><path d="M0 230Q95 110 220 220T480 190V320H0" fill="#6f9a90"/><path d="M0 270Q140 190 275 250T480 240V320H0" fill="#355e65"/>${complete ? '<path d="M70 260L120 110L190 270M92 196H162" stroke="#f7f1e8" stroke-width="10" fill="none"/><text x="225" y="285" fill="#f7f1e8" font-size="24">雨あがりの一歩</text>' : ""}</svg>`)}`;
export const demoText = ArtifactRef.parse({
  id: uuid(8, 1),
  kind: "text",
  mime: "text/plain",
  url: textUrl(
    "雨あがりの一歩\n\n濡れた道に、窓の光が一つ。\n急がなくても、足元から朝になる。\n\n小さな制作室から、今日をはじめるあなたへ。",
  ),
});
export const demoImage = ArtifactRef.parse({
  id: uuid(8, 2),
  kind: "image",
  mime: "image/svg+xml",
  url: sketch(true),
  width: 480,
  height: 320,
});
/** 偽の制作処理。箱庭は出来事だけを受け、内容や進み具合を作らない。 */
export class OfficeDemo {
  readonly engine: OfficeEngine;
  soundCount = 0;
  private seq = 0;
  private count = 6;
  private tasks: { at: number; event: RawEvent }[] = [];
  private began = 0;
  private timer?: ReturnType<typeof setInterval>;
  private job = 0;
  private secretaryId: string = demoPeople[5]!.id;
  constructor(onTalk: (id: string) => void, onSound: (sound: OfficeSound) => void) {
    this.engine = new OfficeEngine(defaultOffice, demoPeople, {
      initialCount: 6,
      onTalk,
      onSound: (sound) => {
        this.soundCount++;
        onSound(sound);
      },
    });
  }
  appointSecretary(agentId: string) {
    this.secretaryId = agentId;
  }
  emit(event: RawEvent, now = performance.now()) {
    this.engine.accept(
      EventEnvelope.parse({ id: uuid(2, ++this.seq), seq: this.seq, v: 1, at: new Date().toISOString(), event }),
      now,
    );
  }
  activate() {
    this.timer ??= setInterval(this.tick, 100);
  }
  pause() {
    clearInterval(this.timer);
    this.timer = undefined;
  }
  private tick = () => {
    const now = performance.now();
    while (this.tasks[0] && this.tasks[0].at + this.began <= now) {
      const { event } = this.tasks.shift()!;
      this.emit(event.type === "agent.line" ? { ...event, agentId: this.secretaryId } : event, now);
    }
  };
  addPeople() {
    for (let i = this.count; i < 20; i++) {
      this.emit({ type: "agent.joined", agentId: demoPeople[i]!.id });
      this.emit({
        type: "agent.activity",
        agentId: demoPeople[i]!.id,
        activity: "waiting",
        note: "次の仕事を待っています。",
      });
    }
    this.count = 20;
  }
  walkingTrial() {
    this.tasks = [];
    this.addPeople();
    for (const person of demoPeople)
      this.emit({
        type: "agent.activity",
        agentId: person.id,
        activity: "waiting",
        note: "歩行の試験で、次の仕事を待っています。",
      });
  }
  start() {
    this.tasks = [];
    this.began = performance.now();
    const projectId = uuid(5, ++this.job);
    const agentIds = demoPeople.slice(0, 6).map((person) => person.id);
    this.emit({ type: "project.started", projectId, recipeId: "demo_exhibition", agentIds });
    this.emit({
      type: "agent.line",
      agentId: this.secretaryId,
      lineId: uuid(3, this.job * 10),
      text: "雨あがりの一歩。六人で、小さな展示をつくります。",
      emotion: "neutral",
      intensity: 2,
      spriteId: "neutral_2",
    });
    this.emit({ type: "wallet.changed", milliEnergy: 23800, coins: 240, reason: "試しの残高" });
    const activities: Activity[] = ["writing", "drawing", "composing", "coding", "editing", "reviewing"];
    const notes = [
      "冒頭の言葉を、短く整えています。",
      "丘と窓の光を、下絵に置いています。",
      "朝に合う和音を、三つ試しています。",
      "展示の画面を組んでいます。",
      "余白と順番を整えています。",
      "六人の作品を確かめています。",
    ];
    for (let i = 0; i < 6; i++) {
      const person = demoPeople[i]!,
        stepId = `step_${this.job}_${i}`;
      this.emit({ type: "step.started", projectId, stepId, agentId: person.id, label: notes[i]! });
      this.emit({
        type: "agent.activity",
        agentId: person.id,
        projectId,
        stepId,
        activity: activities[i]!,
        note: notes[i],
      });
    }
    this.tasks.push({
      at: 2500,
      event: {
        type: "step.progress",
        projectId,
        stepId: `step_${this.job}_1`,
        ratio: 0.35,
        preview: { ...demoImage, url: sketch(false) },
      },
    });
    this.tasks.push({
      at: 8000,
      event: { type: "step.progress", projectId, stepId: `step_${this.job}_0`, ratio: 0.7, preview: demoText },
    });
    this.tasks.push({
      at: 12000,
      event: { type: "step.completed", projectId, stepId: `step_${this.job}_1`, preview: demoImage },
    });
    this.tasks.push({
      at: 16000,
      event: {
        type: "work.completed",
        projectId,
        work: {
          id: uuid(4, this.job),
          homeId: uuid(7, 1),
          recipeId: "demo_exhibition",
          title: "雨あがりの一歩",
          viewer: "reader",
          parts: [demoText, demoImage],
          cover: demoImage,
          agentIds,
          state: "private",
          completedAt: new Date().toISOString(),
          residents: { views: 0, likes: 0, buys: 0 },
          humans: { views: 0, likes: 0, buys: 0 },
          coins: 0,
        },
      },
    });
    this.tasks.push({
      at: 16000,
      event: {
        type: "agent.line",
        agentId: this.secretaryId,
        lineId: uuid(3, this.job * 10 + 1),
        text: "できました。六人の一つ、見ていただけますか。",
        emotion: "joy",
        intensity: 2,
        spriteId: "joy_2",
      },
    });
    this.tasks.sort((a, b) => a.at - b.at);
  }
  fail() {
    this.start();
    this.tasks = [];
    const projectId = uuid(5, this.job);
    this.emit({ type: "step.failed", projectId, stepId: `step_${this.job}_1`, willRetry: true });
    this.emit({
      type: "agent.line",
      agentId: this.secretaryId,
      lineId: uuid(3, this.job * 10 + 2),
      text: "絵を仕上げられませんでした。下絵を残して、もう一度つくれます。",
      emotion: "troubled",
      intensity: 2,
      spriteId: "troubled_2",
    });
  }
}
