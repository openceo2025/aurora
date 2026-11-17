import { ArtifactRef, EventEnvelope, ScriptedLine, WorkView, type Event } from "@aurora/contracts";
import { StageDirector } from "../../stage/director.ts";
import meetVoice from "../../stage/fixtures/meet.ogg?url";
import questionVoice from "../../stage/fixtures/question.ogg?url";
import completeVoice from "../../stage/fixtures/complete.ogg?url";
export const demoVoiceUrls = [meetVoice, questionVoice, completeVoice];

export const uid = (family: number, index = 1) =>
  `${family.toString(16)}0000000-0000-4000-8000-${index.toString(16).padStart(12, "0")}`;
export type DemoScene = "meet" | "choice" | "working" | "complete" | "released";
const homeId = uid(6),
  projectId = uid(5),
  questionId = uid(7),
  workId = uid(4);
export const defaultWord = "雨上がりの景色";
const at = () => new Date().toISOString();
const recorded = {
  meet: ScriptedLine.parse({
    text: "はじめまして。今日は、あなたの好きなものを、一つ形にしたい。",
    emotion: "neutral",
    voiced: true,
  }),
  question: ScriptedLine.parse({
    text: "雨上がりの景色、いいね。どんな続きが好き？",
    emotion: "thinking",
    voiced: true,
  }),
  complete: ScriptedLine.parse({
    text: "できました。あなたの言葉が、ちゃんと入っています。",
    emotion: "proud",
    voiced: true,
  }),
};

/** 偽の処理側。Stage本体とは別に、途中経過・期限切れ・完成を発行する。 */
export class DemoSession {
  readonly director: StageDirector;
  readonly actorId: string;
  readonly word: string;
  phase: "ready" | "choice" | "working" | "complete" | "released" = "ready";
  private speed = 1;
  private seq = 0;
  private lineIndex = 0;
  private enabled = false;
  private timer?: ReturnType<typeof setInterval>;
  private time = 0;
  private jobs: { due: number; run: () => void; tag?: string }[] = [];
  private intro?: EventEnvelope;
  constructor(actorId: string, word = defaultWord, scene: DemoScene = "meet", speed = 1) {
    this.setSpeed(speed);
    this.actorId = actorId;
    this.word = word.trim().slice(0, 60) || defaultWord;
    this.director = new StageDirector(actorId, { homeId });
    // 録り置きの最初の台詞は、表示する前に検査して用意する。
    if (scene === "meet")
      this.intro = EventEnvelope.parse({
        id: uid(2, 1),
        seq: 1,
        v: 1,
        at: at(),
        homeId,
        event: this.prepareLine(recorded.meet.text, "neutral_2", "neutral", meetVoice),
      });
    if (scene === "choice") this.ask();
    if (scene === "working") this.beginWork("morning");
    if (scene === "complete") this.finish();
    if (scene === "released") {
      this.finish();
      this.director.next();
      this.publish();
    }
  }
  setSpeed = (value: number) => {
    this.speed = Number.isFinite(value) ? Math.max(0.25, Math.min(100, value)) : 1;
  };
  private send(event: unknown) {
    // 受け取る境界のStageDirectorが一度だけ検査する。
    this.director.accept({ id: uid(2, ++this.seq), seq: this.seq, v: 1, at: at(), homeId, event });
  }
  private line(text: string, spriteId: string, emotion = "neutral", voice?: string) {
    this.send(this.prepareLine(text, spriteId, emotion, voice));
  }
  private prepareLine(text: string, spriteId: string, emotion = "neutral", voice?: string) {
    return {
      type: "agent.line",
      agentId: this.actorId,
      lineId: uid(3, ++this.lineIndex),
      text,
      emotion,
      intensity: 2,
      spriteId,
      ...(voice ? { voice: { id: uid(9, this.lineIndex), kind: "audio", mime: "audio/ogg", url: voice } } : {}),
    };
  }
  private later(ms: number, run: () => void, tag?: string) {
    this.jobs.push({ due: this.time + ms, run, tag });
    this.jobs.sort((a, b) => a.due - b.due);
    this.clock();
  }
  private clock() {
    if (!this.enabled || this.timer || !this.jobs.length) return;
    let last = performance.now();
    this.timer = setInterval(() => {
      const now = performance.now();
      this.time += (now - last) * this.speed;
      last = now;
      // 遅れた通知を一度に追いつかせず、重い変更の間にも画面を描けるようにする。
      if (this.jobs[0] && this.jobs[0].due <= this.time) this.jobs.shift()!.run();
      if (!this.jobs.length) this.pauseTimer();
    }, 30);
  }
  private pauseTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
  activate = () => {
    this.enabled = true;
    this.clock();
  };
  pause = () => {
    this.enabled = false;
    this.pauseTimer();
  };
  advance = () => {
    if (this.phase === "ready") this.start();
    else this.director.next();
  };
  start = () => {
    if (this.phase !== "ready") return;
    this.phase = "choice";
    if (this.intro) this.send(this.intro.event);
    // 実際の出来事の流れと同じく、一つずつ届ける。開始の押下で四件をまとめて処理しない。
    this.later(30, () => this.line("小さな物語をつくるAIです。呼び方は、あとでいつでも変えられます。", "joy_2", "joy"));
    this.later(60, () =>
      this.line(
        this.word === defaultWord ? recorded.question.text : `${this.word}、いいね。どんな続きが好き？`,
        "thinking_2",
        "thinking",
        this.word === defaultWord ? questionVoice : undefined,
      ),
    );
    this.later(90, () => this.ask());
  };
  private ask() {
    this.phase = "choice";
    this.send({
      type: "question.asked",
      question: {
        id: questionId,
        projectId,
        agentId: this.actorId,
        prompt: "続きに置く景色は、どちらが好き？",
        options: [
          { id: "morning", label: "静かな朝" },
          { id: "town", label: "にぎやかな街" },
        ],
        recommended: "morning",
        expiresAt: new Date(Date.now() + 30000 / this.speed).toISOString(),
      },
    });
    this.later(30000, () => this.resolve("auto", "agent"), "question");
  }
  answer = (_id: string, option: string) => {
    if (!this.director.choose(option)) return;
    this.later(650, () => this.resolve(option, "user"));
  };
  private resolve(option: string, by: "user" | "agent") {
    if (this.phase !== "choice") return;
    this.jobs = this.jobs.filter((job) => job.tag !== "question");
    const chosen = option === "auto" ? "morning" : option;
    this.send({ type: "question.resolved", questionId, optionId: chosen, by });
    this.beginWork(chosen);
  }
  private story() {
    return `雨上がりの、つづき\n\n「${this.word}」と、あなたは言った。\n窓を開けると、昨日の雨を覚えた葉が、朝の光を返した。\n\n道の向こうで、誰かが傘をたたむ。\nまだ乾いていない世界を、一緒に歩いてみよう。`;
  }
  private beginWork(chosen: string) {
    this.phase = "working";
    this.send({
      type: "step.started",
      projectId,
      stepId: "write",
      agentId: this.actorId,
      label: "物語の一行を書いています",
    });
    this.send({
      type: "agent.activity",
      agentId: this.actorId,
      activity: "writing",
      note: "雨のあとに残る光を、言葉にしています。",
    });
    this.line(
      chosen === "town" ? "街の足音から、続きを書いてみます。" : "静かな朝から、続きを書いてみます。",
      "work_idea",
      "curious",
    );
    this.later(1300, () => {
      this.preview(0.25);
      this.line("最初の一文ができました。窓辺の光を入れています。", "work_look_hands", "focused");
    });
    this.later(3600, () => this.preview(0.65));
    this.later(6200, () => {
      this.preview(1);
      this.line(`「${this.word}」が、最初の一行になりました。`, "close_soft_thanks", "fond");
    });
    this.later(8000, () => this.finish());
  }
  private preview(ratio: number) {
    this.send({
      type: "step.progress",
      projectId,
      stepId: "write",
      ratio,
      preview: this.textArtifact(
        Math.round(ratio * 100),
        this.story().slice(0, Math.round(this.story().length * ratio)),
      ),
    });
  }
  private textArtifact(index: number, text: string): ArtifactRef {
    return ArtifactRef.parse({
      id: uid(8, index),
      kind: "text",
      mime: "text/plain",
      url: `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`,
    });
  }
  private finish() {
    this.phase = "complete";
    this.send({ type: "step.completed", projectId, stepId: "write", preview: this.textArtifact(100, this.story()) });
    this.send({ type: "work.completed", projectId, work: this.work() });
    this.send({
      type: "agent.activity",
      agentId: this.actorId,
      activity: "celebrating",
      note: "物語ができました。読んでみてください。",
    });
    this.line(recorded.complete.text, "work_present", "proud", completeVoice);
  }
  private work(): WorkView {
    return WorkView.parse({
      id: workId,
      homeId,
      recipeId: "short_story",
      title: "雨あがりの、つづき",
      viewer: "reader",
      parts: [this.textArtifact(100, this.story())],
      agentIds: [this.actorId],
      state: "private",
      completedAt: at(),
      residents: { views: 0, likes: 0, buys: 0 },
      humans: { views: 0, likes: 0, buys: 0 },
      coins: 0,
    });
  }
  publish = () => {
    if (this.phase !== "complete") return;
    this.phase = "released";
    this.send({ type: "work.released", workId, venue: "library" });
    this.line("小さな図書室へ、物語を届けました。最初の反応を、一緒に読もう。", "joy_2", "joy");
    ["一行目の、光の感じが好き。", "窓を開けたくなる物語だね。", "次の一ページも、読んでみたい。"].forEach(
      (text, index) =>
        this.later((index + 1) * 1200, () =>
          this.send({
            type: "market.reaction",
            workId,
            from: "resident",
            name: ["ミオ", "凪", "葉月"][index],
            kind: "comment",
            text,
          }),
        ),
    );
    this.later(4400, () => {
      this.send({ type: "wallet.changed", milliEnergy: 18000, coins: 3, reason: "AI住民の最初の反応" });
      this.line(`「${this.word}」、AI住民にも届いたみたい。続きも、つくってみたい。`, "close_relaxed_smile", "joy");
    });
  };
  fail = () => {
    if (this.phase !== "working") return;
    this.jobs = [];
    this.send({ type: "step.failed", projectId, stepId: "write", willRetry: true });
    this.line("うまくまとまらなかった。短い一節から、もう一度書いてみます。", "troubled_2", "troubled");
    this.later(2500, () => this.beginWork("morning"));
  };
  sendRaw = (event: Event) => this.send(event);
}
